import Link from "next/link";
import { Pixel } from "./Pixel";
export function Info({ help = false }: { help?: boolean }) {
  return (
    <div className="wrap section stack">
      <Pixel size={76} />
      <h1>{help ? "Help & FAQ" : "Inside NutriLens AI"}</h1>
      {help ? (
        <>
          <details open>
            <summary>How do I scan?</summary>
            <p>
              Allow camera access over HTTPS or localhost. Use even lighting,
              fill the frame and avoid glare. If the camera is unavailable,
              upload or paste a photo. Check each suggestion before saving.
            </p>
          </details>
          <details>
            <summary>Why is a provider unconfigured?</summary>
            <p>
              The operator must apply both database migrations and seed, set the
              Supabase URL and publishable key, enable Google or SMS in Supabase
              Auth and the matching frontend flags, then rebuild. The scanner
              needs a FastAPI URL and a matching service secret. See
              docs/OPERATIONS.md in the repository.
            </p>
          </details>
          <details>
            <summary>Why is a number missing?</summary>
            <p>
              Unknown nutrient values remain blank across the whole meal. Use a
              verified label or add individual weighed ingredients. Household
              units require their actual gram weight.
            </p>
          </details>
          <details>
            <summary>Where are my entries?</summary>
            <p>
              Guest entries clear on reload or sign-in. To sync, sign in before
              logging. A meal and a saved inspection are separate records. Use
              the history review action to log a saved scan.
            </p>
          </details>
          <Link href="/recover">Recover account</Link>
        </>
      ) : (
        <>
          <section className="card stack">
            <h2>What the models see</h2>
            <p>
              The original FoodSense AI research separates plate segmentation
              from produce inspection. Indian Meals v1 uses MobileNetV2 features
              to suggest 15 single dishes or mark broad categories on a thali.
              On a small development check with real photos, the first suggestion
              matched 59 of 75 single dishes. At least two regions matched both
              category and location on 6 of 12 plates. Side dishes can be missed
              or counted twice. The fallback YOLOv8n-seg uses six labels at 320
              pixels. On the Rasoi split, mask mAP at 0.5 IoU was 0.3059. Rice,
              roti and dal are particularly unreliable. Outlines approximate
              detected masks. No model here can weigh a plate accurately from a
              single photo.
            </p>
            <p>
              EfficientNetV2-S uses a 224-pixel crop. The measured 96.34%
              validation accuracy covers 820 isolated crops. An earlier
              end-to-end check got 14 of 24 bundled examples right. Neither
              measures real phone performance. Grad-CAM and occlusion show
              regions influencing a prediction.
            </p>
            <p>
              Photos cannot establish microbiological safety or detect invisible
              pathogens, toxins or undeclared allergens.{" "}
              <a href="https://www.fda.gov/media/90663/download">
                FDA food safety guide ↗
              </a>
            </p>
          </section>
          <section className="card stack">
            <h2>Nutrition sources</h2>
            <p>
              USDA FoodData Central SR Legacy values are scaled per 100 g.
              Indian project estimates come from a small IFCT-style research
              table. They lack verified record IDs. Brand information comes from
              Open Food Facts under ODbL. Always check packaging and recipes.
            </p>
            <a href="https://github.com/Tinexit/Ai-food/tree/main/models/reports">
              Original evaluation reports ↗
            </a>
          </section>
        </>
      )}
      <div className="row">
        <Link href="/scan" className="btn">
          Scan food
        </Link>
        <Link href="/privacy">Privacy</Link>
      </div>
    </div>
  );
}
