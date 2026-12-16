# NutriLens 2.0 · engineering record

## Phase 1 · baseline dd0922a

Reviewed the tracked source tree, root documentation, model reports, research materials, front and back end dependencies and local artifact inventory. The academic report changes and untracked final DOCX predate this branch. Preserve them along with the local SQLite store, images, datasets, checkpoints, evaluation outputs and papers. Historical documents describe several different experiments. Runtime code and actual ONNX outputs take precedence.

* The Next 14 app concentrates capture, timed progress, results and history in one client page. JWTs in local storage, a known signing fallback, public static scans and extension-only upload acceptance leave private data exposed. No Supabase migrations or production identity providers were present. Upgrade to a [supported Next line](https://nextjs.org/support-policy).
* The reference backend actually uses SQLite. Its tests passed 18/18 before changes using an isolated temp directory, with JWT key length and TestClient warnings. No migration of existing users or passwords is authorized.
* Active YOLOv8n segmentation has six labels. Rasoi mask mAP50 0.3059 includes 0.0000 for rice and 0.0028 for dal. A confident binary classifier result cannot validate a missing detection. Applying it automatically to cooked dishes, turning it into a safety verdict and conflating class confidence with freshness are unsafe. Use a separate user-confirmed isolated produce path. Keep saliency distinct from defect locations.
* EfficientNetV2-S validation 96.34% on 820 isolated crops and legacy first-item 14/24 on bundled examples answer different questions. The paper's ResNet experiment and 28-class metadata do not describe the active binary runtime. Checkpoints for Torch and defect detection are local, outside Git.
* The IFCT-style table is 26 curated estimates without row-level citations. It includes cooked recipes, zero defaults and total sugar presented as free sugar. Preserve it as a labelled secondary source. Prefer traceable data, propagate missing values and require corrections before logging. Existing threshold heuristics have no verified regulatory basis.

## Public feature comparison

Product pages and help documents reviewed December 2026. Limitations below are design considerations for applying these patterns, not a hands-on evaluation or claims that an app lacks a feature.

|Product and source|Documented experience|Limitation or risk|NutriLens response|
|---|---|---|---|
|[Cal AI](https://www.calai.app/)|Photo, barcode and text input|Hidden ingredients affect accuracy|Editable dish list and ingredient notes|
|[MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/360045761612-How-to-use-the-Meal-Scanner)|Meal Scan with serving changes|Mobile, language and plan requirements|Browser camera and keyboard search|
|[HealthifyMe](https://www.healthifyme.com/in/)|Snap and coaching|Regional names vary|Aliases, katori and local recipe entry|
|[Cronometer](https://support.cronometer.com/hc/en-us/articles/360018171731-Diary-Overview)|Detailed nutrient reports|Missing fields can distort summaries|Only total complete values, show units|
|[Yuka](https://yuka.io/application/)|Product ratings and detailed sheets|A single rating hides context|Show label data and declarations|
|[Lifesum](https://help.lifesum.com/en/article/traditional-food-tracking-4nzcd7/)|Custom meals and repeating earlier foods|Portions change|Edit before repeating|
|[Foodvisor](https://www.foodvisor.io/)|Photo-based journal|Mixed plates are ambiguous|Numbered regions and corrections|
|[Lose It!](https://loseit.zendesk.com/hc/en-us/articles/47771695186580-How-to-Use-Snap-It)|Photo logging|Weight-focused framing unsuitable for children|Guardian-managed profiles and variety|
|[WaterMinder](https://waterminder.com/)|Quick cups and reminders|Frequent reminders can interrupt|Optional schedule and editable volumes|
|[Finch](https://finchcare.com/about-finch)|Companion supports habits|Streak pressure|Optional Nori milestones without penalties|

## Implementation sequence

2. Build the Pixel Wellness home, shared layout, typography, accessible navigation and original art.
3. Add Supabase SSR, ownership constraints, private storage and consent. Test migrations in disposable PostgreSQL. Leave remote resources untouched.
4. Isolate FastAPI and ONNX from identity, expose typed results and retain research-only tools.
5. Implement sourced search, label capture, portions, editable plate results and conservative nutrition totals.
6. Connect diaries, plans, recipes, household profiles, water and analytics to authenticated persistence. Unsigned exploration stays transient.
7. Check language, touch, contrast, motion and keyboard flows.
8. Exercise model, database, logic and browser paths, type check, lint and build. Record provider gaps.
9. Package standalone inference, deployment setup, API contracts and operating limits.
