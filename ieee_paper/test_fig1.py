import os
import numpy as np
import matplotlib.pyplot as plt
import matplotlib.patches as patches

OUT_DIR = r"d:\intership\AI-food\ieee_paper\figures"
os.makedirs(OUT_DIR, exist_ok=True)

plt.rcParams['font.family'] = 'serif'
plt.rcParams['font.serif'] = ['DejaVu Serif', 'Times New Roman', 'Liberation Serif']
plt.rcParams['figure.dpi'] = 300

def generate_fig1_architecture():
    fig, ax = plt.subplots(figsize=(3.5, 4.6), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')

    # 6 sequential steps with ample height h=13.2 to keep all text strictly inside
    steps = [
        {"y": 85.0, "h": 13.5,
         "title": "1. Multi-Channel Input Ingestion",
         "sub": "Mobile Camera / Laptop Webcam / PC File Upload",
         "detail": "Standard RGB capture (224x224 / 640x640) | Zero extra sensors",
         "bg": "#eff6ff", "edge": "#1f4e79"},

        {"y": 68.0, "h": 13.5,
         "title": "2. Preprocessing & Normalization",
         "sub": "Bicubic Interpolation & Tensor Standardizing",
         "detail": "Aspect-ratio preservation and ImageNet tensor normalization",
         "bg": "#f0fdf4", "edge": "#166534"},

        {"y": 51.0, "h": 13.5,
         "title": "3. Stage 1: Spatial Instance Isolation",
         "sub": "YOLOv8-Seg Instance Segmentation",
         "detail": "Extracts polygon masks & isolated crops (Egg, Rice, Vegetable)",
         "bg": "#fffbeb", "edge": "#b45309"},

        {"y": 34.0, "h": 13.5,
         "title": "4. Stage 2: Deep Residual Classification",
         "sub": "ResNet50 Biological Freshness Grading",
         "detail": "Evaluates physiological decay & outputs Softmax freshness score",
         "bg": "#f5f3ff", "edge": "#6d28d9"},

        {"y": 17.0, "h": 13.5,
         "title": "5. Explainable AI: Grad-CAM Saliency",
         "sub": "Layer4 Gradient Class Activation Mapping",
         "detail": "Synthesizes 2D Jet colormap localizing necrotic rot & fungal spores",
         "bg": "#fef2f2", "edge": "#b91c1c"},

        {"y": 0.0, "h": 13.5,
         "title": "6. Clinical Nutrition & Regulatory Alerts",
         "sub": "RapidFuzz IFCT Matching + FSSAI Engine",
         "detail": "Queries 1,818 IFCT items; computes FAQI score; flags sodium/sugar",
         "bg": "#ecfdf5", "edge": "#047857"}
    ]

    for i, s in enumerate(steps):
        # Draw rounded bounding box
        box = patches.FancyBboxPatch((5, s["y"]), 90, s["h"], boxstyle="round,pad=0.5",
                                     facecolor=s["bg"], edgecolor=s["edge"], linewidth=1.1)
        ax.add_patch(box)

        # Title: top third of the box (with 2.5 units clearance from top)
        ax.text(50, s["y"] + s["h"] - 2.8, s["title"], ha='center', va='center',
                weight='bold', fontsize=7.6, color=s["edge"])

        # Subtitle: middle of the box
        ax.text(50, s["y"] + s["h"] - 6.6, s["sub"], ha='center', va='center',
                weight='bold', fontsize=6.7, color='#1e293b')

        # Detail: bottom third of the box (with 2.8 units clearance from bottom)
        ax.text(50, s["y"] + 2.8, s["detail"], ha='center', va='center',
                fontsize=5.7, color='#475569')

        # Downward connecting arrow between boxes
        if i < len(steps) - 1:
            curr_bottom = s["y"]
            next_top = steps[i+1]["y"] + steps[i+1]["h"]
            ax.annotate('', xy=(50, next_top + 0.3), xytext=(50, curr_bottom - 0.3),
                        arrowprops=dict(facecolor='#1e293b', edgecolor='#1e293b',
                                        arrowstyle='->', lw=1.1))

    plt.tight_layout()
    out_file = os.path.join(OUT_DIR, "fig1_architecture.png")
    fig.savefig(out_file, dpi=300, bbox_inches='tight')
    plt.close(fig)
    print("Saved clean fig1_architecture.png with text strictly inside boxes.")

if __name__ == "__main__":
    generate_fig1_architecture()
