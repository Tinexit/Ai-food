"""Fit an anchor-free localization head on frozen MobileNetV2 feature maps."""
from pathlib import Path
from hashlib import sha256
import numpy as np
import onnx
from onnx import helper, numpy_helper
import onnxruntime as ort
import torch
from torch import nn
import torch.nn.functional as F
from PIL import Image

root = Path(__file__).resolve().parents[1]
data = root / "datasets/sohl"
weights = root / "backend/plates.onnx"
size = 16
torch.set_num_threads(3)
torch.manual_seed(805)


def heldout(file):
    group = file.name.split(".rf.")[0]
    return int(sha256(group.encode()).hexdigest(), 16) % 5 == 0


def backbone():
    feature = "mobilenetv20_features_linearbottleneck12_elemwise_add0"
    model = onnx.load(root / "models/weights/mobilenetv2-7.onnx")
    for axis in (2, 3):
        model.graph.input[0].type.tensor_type.shape.dim[axis].dim_value = size * 16
    del model.graph.value_info[:]
    model = onnx.utils.Extractor(onnx.shape_inference.infer_shapes(model)).extract_model(["data"], [feature])
    model.ir_version = 7  # Initializers are not caller-supplied inputs.
    return model


def examples(session):
    for file in sorted(data.glob("*.jpg")):
        if heldout(file):
            continue
        image = Image.open(file).convert("RGB").resize((256, 256), Image.Resampling.BILINEAR)
        boxes = np.loadtxt(file.with_suffix(".txt"), ndmin=2)
        for flip in (False, True):
            pixels = np.asarray(image) / 255
            if flip:
                pixels = pixels[:, ::-1]
            rgb = ((pixels - [.485,.456,.406]) / [.229,.224,.225]).astype("float32")
            feats = session.run(None, {"data": rgb.transpose(2,0,1)[None]})[0][0]
            target = np.zeros((size, size, 6), dtype=np.float32)
            for cls, x, y, w, h in boxes:
                if min(w,h) < .07:
                    continue
                x, y = ((1-x if flip else x)*size-.5, y*size-.5)
                # Group rare classes without assuming an ingredient or recipe.
                cat = {2:1, 3:2, 10:3, 11:4, 1:5}.get(int(cls), 0)
                for j in range(max(0,round(y)-1), min(size,round(y)+2)):
                    for i in range(max(0,round(x)-1), min(size,round(x)+2)):
                        strength = np.exp(-((x-i)**2+(y-j)**2))
                        if strength > target[j,i,0]:
                            target[j,i] = [strength, x-i, y-j, np.log(w*3), np.log(h*3), cat]
            yield feats, target


def train(model):
    session = ort.InferenceSession(model.SerializeToString(), providers=["CPUExecutionProvider"])
    x, y = [torch.tensor(np.stack(rows)) for rows in zip(*examples(session))]
    print("Training views", len(x), flush=True)
    net = nn.Sequential(nn.BatchNorm2d(96), nn.Dropout2d(.12),
                        nn.Conv2d(96,64,3,padding=1), nn.BatchNorm2d(64), nn.ReLU(),
                        nn.Conv2d(64,48,3,padding=1), nn.BatchNorm2d(48), nn.ReLU(),
                        nn.Conv2d(48,11,1))
    opt = torch.optim.AdamW(net.parameters(), lr=.003)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 24)
    for epoch in range(24):
        for idx in torch.randperm(len(x)).split(32):
            t = y[idx]
            z = net(x[idx]).permute(0,2,3,1)
            heat = t[...,0]
            pos = heat > .22
            cells, truth = z[pos], t[pos]
            prob = z[...,0].sigmoid()
            obj = F.binary_cross_entropy_with_logits(z[...,0], heat, reduction="none")
            loss = (obj * (heat + prob.square())).sum() / heat.sum().clamp(min=1)
            loss += 3 * F.smooth_l1_loss(cells[:,1:5],truth[:,1:5])
            loss += .45 * F.cross_entropy(cells[:,5:],truth[:,5].long())
            opt.zero_grad()
            loss.backward()
            opt.step()
        scheduler.step()
    graph = model.graph
    name = graph.output[0].name
    del graph.output[:]
    for i, layer in enumerate(net.eval()):
        if isinstance(layer, nn.Dropout2d):
            continue
        args = [name]
        attrs = {}
        params = []
        op = "Relu"
        if isinstance(layer, nn.BatchNorm2d):
            op = "BatchNormalization"
            params = [layer.weight,layer.bias,layer.running_mean,layer.running_var]
        elif isinstance(layer, nn.Conv2d):
            op = "Conv"
            params = [layer.weight,layer.bias]
            attrs = {"pads": list(layer.padding)*2, "kernel_shape": list(layer.kernel_size)}
        name = f"plate{i}"
        for j, param in enumerate(params):
            args.append(f"{name}_p{j}")
            graph.initializer.append(numpy_helper.from_array(param.detach().numpy(),args[-1]))
        graph.node.append(helper.make_node(op,args,[name],**attrs))
    graph.output.append(helper.make_tensor_value_info(name,onnx.TensorProto.FLOAT,[1,11,size,size]))
    onnx.save(model,weights)
    onnx.checker.check_model(model)


if __name__ == "__main__":
    train(backbone())
