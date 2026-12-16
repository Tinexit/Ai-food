export type Language = "en" | "hi";

export interface TranslationBundle {
  appTitle: string;
  appSubtitle: string;
  brandBadge: string;

  signIn: string;
  signUp: string;
  signOut: string;
  newScan: string;
  ageMode: string;
  targetAge: string;

  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;

  ageTitle: string;
  ageHint: string;
  child: string;
  adult: string;
  elderly: string;
  childDesc: string;
  adultDesc: string;
  elderlyDesc: string;

  uploadTitle: string;
  uploadSubtitle: string;
  dragActive: string;
  choosePhoto: string;
  useCamera: string;
  orDivider: string;
  tipsTitle: string;
  tipLight: string;
  tipSteady: string;
  tipFill: string;
  tipClean: string;
  samplesTitle: string;
  sampleApple: string;
  sampleTomato: string;
  sampleBanana: string;
  supportedTitle: string;
  supportedNote: string;

  previewTitle: string;
  previewSubtitle: string;
  analyzeButton: string;
  chooseDifferent: string;
  retakePhoto: string;
  fileReady: string;
  compressedTo: string;

  analyzingTitle: string;
  analyzingSubtitle: string;
  stepPhoto: string;
  stepSegment: string;
  stepFreshness: string;
  stepNutrition: string;
  stepExplain: string;
  elapsed: string;
  cancelAnalysis: string;
  analyzingHint: string;

  errorTitle: string;
  errorNetworkTitle: string;
  errorBackendBody: string;
  errorRetry: string;
  errorChooseAnother: string;
  offlineBanner: string;
  offlineBannerBody: string;
  retryConnection: string;
  checkingConnection: string;
  backendOnline: string;
  backendDegraded: string;

  verdictSafe: string;
  verdictCaution: string;
  verdictUnsafe: string;
  verdictLabel: string;
  itemsDetected: string;
  freshCount: string;
  rottenCount: string;
  uncertainCount: string;
  ageTarget: string;
  processedIn: string;
  modelPipeline: string;
  wholeImageFallback: string;
  labelScopeTitle: string;
  labelScopeBody: string;

  itemsTitle: string;
  itemSelected: string;
  originalPhoto: string;
  heatmapTitle: string;
  heatmapGradcamNote: string;
  heatmapOcclusionNote: string;
  heatmapNoneNote: string;
  heatmapUnavailable: string;
  explanationTitle: string;

  fresh: string;
  rotten: string;
  uncertain: string;
  qualityScore: string;
  confidence: string;
  healthScore: string;
  grade: string;
  detectionSourceSegmentation: string;
  detectionSourceClassifier: string;
  detectionSourceFallback: string;
  labelConfidence: string;

  nutritionTitle: string;
  nutritionSubtitle: string;
  per100g: string;
  portionTitle: string;
  portionGrams: string;
  portionHint: string;
  scaledValues: string;
  nutritionUnavailable: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  sugar: string;
  sodium: string;
  satFat: string;
  allergens: string;
  origin: string;
  localTip: string;
  fssaiNote: string;

  healthTitle: string;
  healthSubtitle: string;
  healthGood: string;
  healthReview: string;
  healthAvoid: string;
  ageContextChild: string;
  ageContextAdult: string;
  ageContextElderly: string;

  reanalyzeTitle: string;
  reanalyzeBody: string;
  reanalyzeButton: string;
  reanalyzing: string;
  resultDisclaimer: string;

  historyTitle: string;
  historySignedIn: string;
  historySignInTitle: string;
  historySignInBody: string;
  historySignInCta: string;
  historyEmpty: string;
  historyError: string;
  historyRetry: string;
  historyRefresh: string;
  historyFood: string;
  historyAge: string;
  historyVerdict: string;
  historyScore: string;
  historyCalories: string;
  historyDate: string;
  historyDelete: string;
  historyDeleteConfirm: string;
  historyCancel: string;

  footerDisclaimer: string;
  footerData: string;
  footerPowered: string;

  cameraTitle: string;
  cameraStarting: string;
  cameraPermissionTitle: string;
  cameraPermissionBody: string;
  cameraInsecureTitle: string;
  cameraInsecureBody: string;
  cameraNotFoundTitle: string;
  cameraNotFoundBody: string;
  cameraBusyTitle: string;
  cameraBusyBody: string;
  cameraTimeoutTitle: string;
  cameraTimeoutBody: string;
  cameraRetry: string;
  cameraFlip: string;
  cameraCapture: string;
  cameraUse: string;
  cameraRetake: string;
  cameraFraming: string;
  cameraTipsTitle: string;
  cameraTip1: string;
  cameraTip2: string;
  cameraTip3: string;

  close: string;
  back: string;
  languageEnglish: string;
  languageHindi: string;
}

export const translations: Record<Language, TranslationBundle> = {
  en: {
    appTitle: "NutriLens AI",
    appSubtitle: "Food freshness, nutrition and age-aware safety",
    brandBadge: "ONNX · CPU",

    signIn: "Sign in",
    signUp: "Sign up",
    signOut: "Sign out",
    newScan: "New scan",
    ageMode: "mode",
    targetAge: "Target age group",

    heroBadge: "Two-stage vision · no cloud required",
    heroTitle: "Know what is on your plate",
    heroSubtitle:
      "Upload or capture one clear photo. We separate the dishes, grade freshness, show what the model looked at, and check sodium, sugar and saturated fat against age-specific screening limits.",
    ageTitle: "Who is this meal for?",
    ageHint: "Alerts are tailored to the selected age group.",
    child: "Child",
    adult: "Adult",
    elderly: "Elderly",
    childDesc: "0–12 yrs · stricter sugar limits",
    adultDesc: "13–59 yrs · standard limits",
    elderlyDesc: "60+ yrs · sodium & protein focus",

    uploadTitle: "Add a food photo",
    uploadSubtitle:
      "Drag and drop a JPG, PNG or WEBP, or use your phone camera. One plate or one produce item per photo works best.",
    dragActive: "Drop the photo here",
    choosePhoto: "Choose photo",
    useCamera: "Use camera",
    orDivider: "or",
    tipsTitle: "For a reliable result",
    tipLight: "Use bright, even light — avoid harsh flash.",
    tipSteady: "Hold steady and tap the food to focus.",
    tipFill: "Fill the frame with the food, not the table.",
    tipClean: "Wipe the lens and avoid heavy filters.",
    samplesTitle: "No photo handy? Try a sample",
    sampleApple: "Fresh apple",
    sampleTomato: "Fresh tomato",
    sampleBanana: "Rotten banana",
    supportedTitle: "Designed for Indian thalis and produce",
    supportedNote:
      "The bundled demo model recognises rice, egg, tomato, vegetable, roti and dal. Retrain Stage 1 for wider dish coverage.",

    previewTitle: "Check the photo",
    previewSubtitle:
      "Make sure the food is clearly visible. The image is compressed on your device before upload.",
    analyzeButton: "Analyze freshness",
    chooseDifferent: "Choose a different photo",
    retakePhoto: "Retake photo",
    fileReady: "Photo ready",
    compressedTo: "Compressed to",

    analyzingTitle: "Inspecting the plate",
    analyzingSubtitle:
      "Running segmentation, freshness classification, nutrition lookup and age-aware risk rules.",
    stepPhoto: "Checking photo quality",
    stepSegment: "Separating the dishes",
    stepFreshness: "Grading freshness",
    stepNutrition: "Matching IFCT nutrition",
    stepExplain: "Building the explanation",
    elapsed: "elapsed",
    cancelAnalysis: "Cancel",
    analyzingHint:
      "Large thalis with many items take longer. This runs on CPU, so please keep the tab open.",

    errorTitle: "Inspection did not complete",
    errorNetworkTitle: "Backend is unreachable",
    errorBackendBody:
      "Start the FastAPI server and try again. The app never shows a simulated result.",
    errorRetry: "Try again",
    errorChooseAnother: "Choose another photo",
    offlineBanner: "Backend offline",
    offlineBannerBody: "Results are unavailable until the API is running.",
    retryConnection: "Retry connection",
    checkingConnection: "Checking…",
    backendOnline: "API connected",
    backendDegraded: "API running without a model",

    verdictSafe: "No visible spoilage detected",
    verdictCaution: "Check before eating",
    verdictUnsafe: "Do not eat",
    verdictLabel: "Plate verdict",
    itemsDetected: "items detected",
    freshCount: "fresh",
    rottenCount: "spoiled",
    uncertainCount: "unclear",
    ageTarget: "Graded for",
    processedIn: "Processed in",
    modelPipeline: "YOLOv8-seg → EfficientNetV2-S → IFCT / FSSAI",
    wholeImageFallback:
      "No separate dish was found — the whole photo was checked.",
    labelScopeTitle: "Model label scope",
    labelScopeBody:
      "The current Stage 1 demo model only knows these classes. A dish outside this list may be mislabelled; freshness scoring still runs on the detected crop.",

    itemsTitle: "Detected items",
    itemSelected: "Selected item",
    originalPhoto: "Original photo",
    heatmapTitle: "Where the model looked",
    heatmapGradcamNote: "Grad-CAM activation over this item's crop.",
    heatmapOcclusionNote:
      "ONNX occlusion map: brighter areas changed the freshness score most. This is not Grad-CAM.",
    heatmapNoneNote:
      "No heatmap was generated for this run. Enable EXPLAIN_MODE=occlusion or install torch for Grad-CAM.",
    heatmapUnavailable: "Heatmap unavailable",
    explanationTitle: "Why this grade",

    fresh: "Fresh",
    rotten: "Spoiled",
    uncertain: "Unclear",
    qualityScore: "Freshness score",
    confidence: "Confidence",
    healthScore: "Health score",
    grade: "Grade",
    detectionSourceSegmentation: "Detected by segmentation",
    detectionSourceClassifier: "Identified by classifier",
    detectionSourceFallback: "Whole-image fallback",
    labelConfidence: "Label confidence",

    nutritionTitle: "Nutrition",
    nutritionSubtitle: "IFCT-based values for the selected item.",
    per100g: "per 100 g",
    portionTitle: "Portion",
    portionGrams: "grams",
    portionHint: "Slide to estimate the portion actually eaten.",
    scaledValues: "values for this portion",
    nutritionUnavailable:
      "No verified IFCT record matched this label, so nutrient values are not shown.",
    calories: "Calories",
    protein: "Protein",
    carbs: "Carbohydrates",
    fat: "Total fat",
    fiber: "Fibre",
    sugar: "Free sugar",
    sodium: "Sodium",
    satFat: "Saturated fat",
    allergens: "Allergens",
    origin: "Regional origin",
    localTip: "Local tip",
    fssaiNote: "FSSAI note",

    healthTitle: "Age-aware screening",
    healthSubtitle:
      "Simple FSSAI/WHO-style thresholds for sodium, sugar and saturated fat. Screening guidance, not a diagnosis.",
    healthGood: "Good",
    healthReview: "Review",
    healthAvoid: "Avoid",
    ageContextChild: "Child limits apply: lower sugar and sodium thresholds.",
    ageContextAdult:
      "Adult limits apply: standard FSSAI/WHO screening thresholds.",
    ageContextElderly:
      "Elderly limits apply: stricter sodium and a protein check.",

    reanalyzeTitle: "Age group changed",
    reanalyzeBody:
      "This result was graded for {age}. Re-run the same photo to apply the newly selected age group.",
    reanalyzeButton: "Re-analyze for {age}",
    reanalyzing: "Re-analyzing…",
    resultDisclaimer:
      "AI screening cannot detect invisible pathogens, toxins or allergens. When in doubt, throw the food out.",

    historyTitle: "Recent scans",
    historySignedIn: "Saved to your account",
    historySignInTitle: "Sign in to keep your scans",
    historySignInBody:
      "Scan history and profile settings are stored per account. Guests can still inspect photos.",
    historySignInCta: "Sign in or create an account",
    historyEmpty: "No scans yet. Your next inspection will appear here.",
    historyError: "Could not load scan history.",
    historyRetry: "Retry",
    historyRefresh: "Refresh",
    historyFood: "Food",
    historyAge: "Age group",
    historyVerdict: "Verdict",
    historyScore: "Score",
    historyCalories: "Energy",
    historyDate: "Date",
    historyDelete: "Delete scan",
    historyDeleteConfirm: "Delete?",
    historyCancel: "Cancel",

    footerDisclaimer:
      "This is an AI screening tool, not medical advice. Visual checks cannot detect invisible pathogens. Consult a qualified nutritionist or doctor for dietary decisions.",
    footerData:
      "Nutrition references: IFCT 2017 / ICMR-NIN curated subset. Risk thresholds are simplified FSSAI/WHO-style screening rules.",
    footerPowered: "YOLOv8-seg · EfficientNetV2-S · ONNX Runtime · RapidFuzz",

    cameraTitle: "Camera",
    cameraStarting: "Starting camera…",
    cameraPermissionTitle: "Camera permission blocked",
    cameraPermissionBody:
      "Allow camera access for this site in your browser settings, then retry. On iPhone, use Safari and HTTPS.",
    cameraInsecureTitle: "Camera needs HTTPS",
    cameraInsecureBody:
      "Browsers only allow the camera on HTTPS or localhost. Open the app over HTTPS or on localhost.",
    cameraNotFoundTitle: "No camera found",
    cameraNotFoundBody: "Connect a camera or use the photo picker instead.",
    cameraBusyTitle: "Camera is busy",
    cameraBusyBody: "Another app may be using the camera. Close it and retry.",
    cameraTimeoutTitle: "Camera did not start",
    cameraTimeoutBody:
      "The camera took too long to respond. Allow camera access, close other camera apps, then retry — or use the photo picker instead.",
    cameraRetry: "Retry camera",
    cameraFlip: "Flip camera",
    cameraCapture: "Capture photo",
    cameraUse: "Use this photo",
    cameraRetake: "Retake",
    cameraFraming: "Keep the food inside the frame",
    cameraTipsTitle: "Photo tips",
    cameraTip1: "Bright room, no direct flash",
    cameraTip2: "Hold the phone above the plate",
    cameraTip3: "One plate or one item per photo",

    close: "Close",
    back: "Back",
    languageEnglish: "English",
    languageHindi: "हिन्दी",
  },
  hi: {
    appTitle: "न्यूट्रीलेंस एआई",
    appSubtitle: "खाद्य ताजगी, पोषण और आयु-आधारित सुरक्षा",
    brandBadge: "ONNX · CPU",

    signIn: "साइन इन",
    signUp: "साइन अप",
    signOut: "साइन आउट",
    newScan: "नया स्कैन",
    ageMode: "मोड",
    targetAge: "लक्षित आयु वर्ग",

    heroBadge: "दो-चरणीय विज़न · क्लाउड की ज़रूरत नहीं",
    heroTitle: "जानें आपकी थाली में क्या है",
    heroSubtitle:
      "एक साफ फोटो अपलोड करें या खींचें। हम हर व्यंजन अलग करते हैं, ताजगी जांचते हैं, दिखाते हैं कि मॉडल ने कहां देखा, और आपकी आयु के अनुसार सोडियम, शर्करा और संतृप्त वसा की जांच करते हैं।",
    ageTitle: "यह भोजन किसके लिए है?",
    ageHint: "चेतावनियां चुने गए आयु वर्ग के अनुसार बदलती हैं।",
    child: "बच्चा",
    adult: "वयस्क",
    elderly: "वृद्ध",
    childDesc: "0–12 वर्ष · शर्करा की सख्त सीमा",
    adultDesc: "13–59 वर्ष · सामान्य सीमा",
    elderlyDesc: "60+ वर्ष · सोडियम और प्रोटीन",

    uploadTitle: "खाने की फोटो जोड़ें",
    uploadSubtitle:
      "JPG, PNG या WEBP फोटो यहां छोड़ें, या फोन कैमरा खोलें। एक थाली या एक फल/सब्जी की फोटो सबसे अच्छी रहती है।",
    dragActive: "फोटो यहां छोड़ें",
    choosePhoto: "फोटो चुनें",
    useCamera: "कैमरा खोलें",
    orDivider: "या",
    tipsTitle: "भरोसेमंद परिणाम के लिए",
    tipLight: "तेज, समान रोशनी रखें — सीधे फ्लैश से बचें।",
    tipSteady: "फोन स्थिर रखें और खाने पर फोकस करें।",
    tipFill: "फ्रेम में खाना भरें, मेज़ नहीं।",
    tipClean: "लेंस पोंछें और भारी फिल्टर न लगाएं।",
    samplesTitle: "फोटो नहीं है? नमूना आज़माएं",
    sampleApple: "ताजा सेब",
    sampleTomato: "ताजा टमाटर",
    sampleBanana: "खराब केला",
    supportedTitle: "भारतीय थाली और ताज़ा उपज के लिए",
    supportedNote:
      "मौजूदा डेमो मॉडल चावल, अंडा, टमाटर, सब्जी, रोटी और दाल पहचानता है। अधिक व्यंजनों के लिए Stage 1 को दोबारा प्रशिक्षित करें।",

    previewTitle: "फोटो जांचें",
    previewSubtitle:
      "सुनिश्चित करें कि खाना साफ दिख रहा है। अपलोड से पहले फोटो आपके फोन में ही छोटी की जाती है।",
    analyzeButton: "ताजगी जांचें",
    chooseDifferent: "दूसरी फोटो चुनें",
    retakePhoto: "फोटो दोबारा लें",
    fileReady: "फोटो तैयार",
    compressedTo: "छोटी करके",

    analyzingTitle: "थाली की जांच हो रही है",
    analyzingSubtitle:
      "सेगमेंटेशन, ताजगी वर्गीकरण, पोषण लुकअप और आयु-आधारित जोखिम नियम चल रहे हैं।",
    stepPhoto: "फोटो गुणवत्ता जांच",
    stepSegment: "व्यंजन अलग करना",
    stepFreshness: "ताजगी का ग्रेड",
    stepNutrition: "IFCT पोषण मिलान",
    stepExplain: "स्पष्टीकरण बनाना",
    elapsed: "समय",
    cancelAnalysis: "रद्द करें",
    analyzingHint:
      "अधिक व्यंजनों वाली थाली में समय लगता है। यह CPU पर चलता है, इसलिए टैब खुला रखें।",

    errorTitle: "जांच पूरी नहीं हुई",
    errorNetworkTitle: "बैकएंड उपलब्ध नहीं है",
    errorBackendBody:
      "FastAPI सर्वर शुरू करें और दोबारा प्रयास करें। ऐप कभी नकली परिणाम नहीं दिखाता।",
    errorRetry: "दोबारा प्रयास करें",
    errorChooseAnother: "दूसरी फोटो चुनें",
    offlineBanner: "बैकएंड ऑफलाइन",
    offlineBannerBody: "API चालू होने तक परिणाम उपलब्ध नहीं हैं।",
    retryConnection: "कनेक्शन दोबारा जांचें",
    checkingConnection: "जांच हो रही है…",
    backendOnline: "API जुड़ा है",
    backendDegraded: "API चालू है लेकिन मॉडल नहीं",

    verdictSafe: "खराब होने के संकेत नहीं दिखे",
    verdictCaution: "खाने से पहले जांचें",
    verdictUnsafe: "न खाएं",
    verdictLabel: "थाली का निर्णय",
    itemsDetected: "वस्तुएं मिलीं",
    freshCount: "ताज़ा",
    rottenCount: "खराब",
    uncertainCount: "अस्पष्ट",
    ageTarget: "के लिए जांचा",
    processedIn: "समय",
    modelPipeline: "YOLOv8-seg → EfficientNetV2-S → IFCT / FSSAI",
    wholeImageFallback: "अलग व्यंजन नहीं मिला — पूरी फोटो जांची गई।",
    labelScopeTitle: "मॉडल के लेबल",
    labelScopeBody:
      "मौजूदा Stage 1 डेमो मॉडल केवल इन वर्गों को जानता है। सूची से बाहर का व्यंजन गलत नाम पा सकता है; ताजगी फिर भी क्रॉप पर जांची जाती है।",

    itemsTitle: "मिली वस्तुएं",
    itemSelected: "चुनी गई वस्तु",
    originalPhoto: "मूल फोटो",
    heatmapTitle: "मॉडल ने कहां देखा",
    heatmapGradcamNote: "इस क्रॉप पर Grad-CAM सक्रियता।",
    heatmapOcclusionNote:
      "ONNX occlusion मैप: चमकीले हिस्से ने ताजगी स्कोर सबसे अधिक बदला। यह Grad-CAM नहीं है।",
    heatmapNoneNote:
      "इस रन में हीटमैप नहीं बना। Grad-CAM के लिए torch स्थापित करें या EXPLAIN_MODE=occlusion चलाएं।",
    heatmapUnavailable: "हीटमैप उपलब्ध नहीं",
    explanationTitle: "यह ग्रेड क्यों",

    fresh: "ताज़ा",
    rotten: "खराब",
    uncertain: "अस्पष्ट",
    qualityScore: "ताजगी स्कोर",
    confidence: "विश्वसनीयता",
    healthScore: "स्वास्थ्य स्कोर",
    grade: "ग्रेड",
    detectionSourceSegmentation: "सेगमेंटेशन से मिला",
    detectionSourceClassifier: "क्लासिफायर ने पहचाना",
    detectionSourceFallback: "पूरी फोटो पर जांच",
    labelConfidence: "लेबल विश्वसनीयता",

    nutritionTitle: "पोषण",
    nutritionSubtitle: "चुनी गई वस्तु के लिए IFCT-आधारित मान।",
    per100g: "प्रति 100 ग्राम",
    portionTitle: "मात्रा",
    portionGrams: "ग्राम",
    portionHint: "वास्तव में खाई गई मात्रा का अनुमान लगाएं।",
    scaledValues: "इस मात्रा के मान",
    nutritionUnavailable:
      "इस लेबल का सत्यापित IFCT रिकॉर्ड नहीं मिला, इसलिए पोषक मान नहीं दिखाए गए हैं।",
    calories: "कैलोरी",
    protein: "प्रोटीन",
    carbs: "कार्बोहाइड्रेट",
    fat: "कुल वसा",
    fiber: "फाइबर",
    sugar: "शर्करा",
    sodium: "सोडियम",
    satFat: "संतृप्त वसा",
    allergens: "एलर्जी",
    origin: "क्षेत्रीय उत्पत्ति",
    localTip: "स्थानीय सुझाव",
    fssaiNote: "FSSAI टिप्पणी",

    healthTitle: "आयु-आधारित जांच",
    healthSubtitle:
      "सोडियम, शर्करा और संतृप्त वसा के लिए सरल FSSAI/WHO-शैली सीमाएं। यह स्क्रीनिंग मार्गदर्शन है, निदान नहीं।",
    healthGood: "अच्छा",
    healthReview: "जांचें",
    healthAvoid: "बचें",
    ageContextChild: "बच्चों की सीमा: शर्करा और सोडियम अधिक सख्त।",
    ageContextAdult: "वयस्क सीमा: सामान्य FSSAI/WHO स्क्रीनिंग।",
    ageContextElderly: "वृद्ध सीमा: सोडियम अधिक सख्त और प्रोटीन जांच।",

    reanalyzeTitle: "आयु वर्ग बदला",
    reanalyzeBody:
      "यह परिणाम {age} के लिए जांचा गया था। नए आयु वर्ग के लिए वही फोटो दोबारा जांचें।",
    reanalyzeButton: "{age} के लिए दोबारा जांचें",
    reanalyzing: "दोबारा जांच हो रही है…",
    resultDisclaimer:
      "एआई स्क्रीनिंग अदृश्य रोगाणु, विष या एलर्जी नहीं पकड़ सकती। संदेह हो तो भोजन फेंक दें।",

    historyTitle: "हाल के स्कैन",
    historySignedIn: "आपके खाते में सहेजे गए",
    historySignInTitle: "स्कैन सहेजने के लिए साइन इन करें",
    historySignInBody:
      "स्कैन इतिहास और प्रोफ़ाइल सेटिंग्स हर खाते में अलग रहती हैं। बिना खाते के भी फोटो जांच सकते हैं।",
    historySignInCta: "साइन इन करें या खाता बनाएं",
    historyEmpty: "अभी कोई स्कैन नहीं। अगली जांच यहां दिखेगी।",
    historyError: "स्कैन इतिहास लोड नहीं हो सका।",
    historyRetry: "दोबारा कोशिश",
    historyRefresh: "रिफ़्रेश",
    historyFood: "भोजन",
    historyAge: "आयु वर्ग",
    historyVerdict: "निर्णय",
    historyScore: "स्कोर",
    historyCalories: "ऊर्जा",
    historyDate: "तारीख",
    historyDelete: "स्कैन हटाएं",
    historyDeleteConfirm: "हटाएं?",
    historyCancel: "रद्द",

    footerDisclaimer:
      "यह एआई स्क्रीनिंग टूल है, चिकित्सा सलाह नहीं। दिखने से न पकड़े जाने वाले रोगाणु इस जांच में नहीं आते। आहार संबंधी निर्णय के लिए योग्य पोषण विशेषज्ञ या डॉक्टर से सलाह लें।",
    footerData:
      "पोषण संदर्भ: IFCT 2017 / ICMR-NIN चयनित उपसमूह। जोखिम सीमाएं सरल FSSAI/WHO-शैली नियम हैं।",
    footerPowered: "YOLOv8-seg · EfficientNetV2-S · ONNX Runtime · RapidFuzz",

    cameraTitle: "कैमरा",
    cameraStarting: "कैमरा शुरू हो रहा है…",
    cameraPermissionTitle: "कैमरा अनुमति बंद है",
    cameraPermissionBody:
      "ब्राउज़र सेटिंग्स में इस साइट के लिए कैमरा चालू करें, फिर दोबारा कोशिश करें। iPhone पर Safari और HTTPS इस्तेमाल करें।",
    cameraInsecureTitle: "कैमरे के लिए HTTPS चाहिए",
    cameraInsecureBody:
      "ब्राउज़र केवल HTTPS या localhost पर कैमरा देते हैं। ऐप को HTTPS या localhost पर खोलें।",
    cameraNotFoundTitle: "कोई कैमरा नहीं मिला",
    cameraNotFoundBody: "कैमरा जोड़ें या फोटो चुनने का विकल्प इस्तेमाल करें।",
    cameraBusyTitle: "कैमरा व्यस्त है",
    cameraBusyBody:
      "कोई अन्य ऐप कैमरा इस्तेमाल कर रहा हो सकता है। उसे बंद करें और दोबारा कोशिश करें।",
    cameraTimeoutTitle: "कैमरा शुरू नहीं हुआ",
    cameraTimeoutBody:
      "कैमरा जवाब देने में बहुत समय ले रहा है। कैमरा अनुमति दें, दूसरे कैमरा ऐप बंद करें, फिर कोशिश करें — या फोटो चुनने का विकल्प इस्तेमाल करें।",
    cameraRetry: "कैमरा दोबारा खोलें",
    cameraFlip: "कैमरा बदलें",
    cameraCapture: "फोटो खींचें",
    cameraUse: "यह फोटो इस्तेमाल करें",
    cameraRetake: "दोबारा लें",
    cameraFraming: "खाने को फ्रेम के अंदर रखें",
    cameraTipsTitle: "फोटो सुझाव",
    cameraTip1: "उज्ज्वल कमरा, सीधा फ्लैश नहीं",
    cameraTip2: "फोन को थाली के ऊपर रखें",
    cameraTip3: "एक थाली या एक वस्तु प्रति फोटो",

    close: "बंद करें",
    back: "वापस",
    languageEnglish: "English",
    languageHindi: "हिन्दी",
  },
};

export const UI_STRINGS = translations;
