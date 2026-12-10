"""IFCT-style nutrition lookup and age-aware FSSAI/WHO risk rules.

Important honesty note
-----------------------
This module ships a *curated subset* of per-100 g values based on IFCT 2017 /
ICMR-NIN tables and standard cooked-dish composition. It is not the full 1,818
record IFCT database. When a food is not in the subset we return
`available=False` instead of inventing numbers.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from rapidfuzz import fuzz, process

from schemas import AgeGroup, HealthRisk, LanguageCode, NutritionData, QualityClass


# ---------------------------------------------------------------------------
# Per-100 g reference values
# ---------------------------------------------------------------------------

FOODS: dict[str, dict[str, Any]] = {
    "apple": {
        "en": "Apple", "hi": "सेब",
        "calories_kcal": 52, "protein_g": 0.3, "carbohydrates_g": 13.8,
        "fat_g": 0.2, "fiber_g": 2.4, "sugar_g": 10.4, "sodium_mg": 1,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Himachal Pradesh, Kashmir, Uttarakhand",
        "tip_en": "Eat with the skin for more fibre and polyphenols.",
        "tip_hi": "अधिक फाइबर और एंटीऑक्सीडेंट के लिए सेब को छिलके सहित खाएं।",
    },
    "banana": {
        "en": "Banana", "hi": "केला",
        "calories_kcal": 89, "protein_g": 1.1, "carbohydrates_g": 22.8,
        "fat_g": 0.3, "fiber_g": 2.6, "sugar_g": 12.2, "sodium_mg": 1,
        "saturated_fat_g": 0.11, "allergens": "None",
        "origin": "Maharashtra, Tamil Nadu, Gujarat",
        "tip_en": "A quick source of potassium; good before or after exercise.",
        "tip_hi": "पोटैशियम का अच्छा स्रोत; व्यायाम से पहले या बाद में उपयुक्त।",
    },
    "orange": {
        "en": "Orange", "hi": "संतरा",
        "calories_kcal": 47, "protein_g": 0.9, "carbohydrates_g": 11.8,
        "fat_g": 0.1, "fiber_g": 2.4, "sugar_g": 9.4, "sodium_mg": 0,
        "saturated_fat_g": 0.01, "allergens": "None",
        "origin": "Nagpur, Coorg, Punjab",
        "tip_en": "Rich in vitamin C; whole fruit is better than juice.",
        "tip_hi": "विटामिन C से भरपूर; जूस की तुलना में पूरा फल बेहतर है।",
    },
    "tomato": {
        "en": "Tomato", "hi": "टमाटर",
        "calories_kcal": 18, "protein_g": 0.9, "carbohydrates_g": 3.9,
        "fat_g": 0.2, "fiber_g": 1.2, "sugar_g": 2.6, "sodium_mg": 5,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Karnataka, Andhra Pradesh, Maharashtra",
        "tip_en": "Lycopene is better absorbed when cooked with a little oil.",
        "tip_hi": "थोड़े तेल के साथ पकाने पर लाइकोपीन बेहतर अवशोषित होता है।",
    },
    "potato": {
        "en": "Potato", "hi": "आलू",
        "calories_kcal": 77, "protein_g": 2.0, "carbohydrates_g": 17.5,
        "fat_g": 0.1, "fiber_g": 2.2, "sugar_g": 0.8, "sodium_mg": 6,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Uttar Pradesh, West Bengal, Bihar",
        "tip_en": "Boiling or baking keeps the fat low; avoid deep frying.",
        "tip_hi": "उबालना या सेंकना कम वसा रखता है; तलने से बचें।",
    },
    "capsicum": {
        "en": "Capsicum", "hi": "शिमला मिर्च",
        "calories_kcal": 31, "protein_g": 1.0, "carbohydrates_g": 6.0,
        "fat_g": 0.3, "fiber_g": 2.1, "sugar_g": 4.2, "sodium_mg": 4,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Himachal Pradesh, Karnataka",
        "tip_en": "High in vitamin C; add near the end of cooking.",
        "tip_hi": "विटामिन C से भरपूर; पकाने के अंत में डालें।",
    },
    "carrot": {
        "en": "Carrot", "hi": "गाजर",
        "calories_kcal": 41, "protein_g": 0.9, "carbohydrates_g": 9.6,
        "fat_g": 0.2, "fiber_g": 2.8, "sugar_g": 4.7, "sodium_mg": 69,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Punjab, Haryana, Uttar Pradesh",
        "tip_en": "Beta-carotene absorbs better with a small amount of fat.",
        "tip_hi": "थोड़ी वसा के साथ बीटा-कैरोटीन बेहतर अवशोषित होता है।",
    },
    "cucumber": {
        "en": "Cucumber", "hi": "खीरा",
        "calories_kcal": 15, "protein_g": 0.7, "carbohydrates_g": 3.6,
        "fat_g": 0.1, "fiber_g": 0.5, "sugar_g": 1.7, "sodium_mg": 2,
        "saturated_fat_g": 0.01, "allergens": "None",
        "origin": "Karnataka, Andhra Pradesh, Gujarat",
        "tip_en": "Very low calorie; wash well before eating raw.",
        "tip_hi": "बहुत कम कैलोरी; कच्चा खाने से पहले अच्छी तरह धोएं।",
    },
    "guava": {
        "en": "Guava", "hi": "अमरूद",
        "calories_kcal": 68, "protein_g": 2.6, "carbohydrates_g": 14.3,
        "fat_g": 1.0, "fiber_g": 5.4, "sugar_g": 8.9, "sodium_mg": 2,
        "saturated_fat_g": 0.27, "allergens": "None",
        "origin": "Uttar Pradesh, Maharashtra, Bihar",
        "tip_en": "One of the highest-fibre common fruits in India.",
        "tip_hi": "भारत के सबसे अधिक फाइबर वाले आम फलों में से एक।",
    },
    "pomegranate": {
        "en": "Pomegranate", "hi": "अनार",
        "calories_kcal": 83, "protein_g": 1.7, "carbohydrates_g": 18.7,
        "fat_g": 1.2, "fiber_g": 4.0, "sugar_g": 13.7, "sodium_mg": 3,
        "saturated_fat_g": 0.12, "allergens": "None",
        "origin": "Maharashtra, Gujarat, Karnataka",
        "tip_en": "Arils are fibre-rich; the juice loses most of the fibre.",
        "tip_hi": "दाने फाइबर से भरपूर हैं; जूस में अधिकांश फाइबर नहीं रहता।",
    },
    "jujube": {
        "en": "Jujube (ber)", "hi": "बेर",
        "calories_kcal": 79, "protein_g": 1.2, "carbohydrates_g": 20.2,
        "fat_g": 0.2, "fiber_g": 1.6, "sugar_g": 12.5, "sodium_mg": 3,
        "saturated_fat_g": 0.04, "allergens": "None",
        "origin": "Rajasthan, Gujarat, Madhya Pradesh",
        "tip_en": "Sweet and crunchy; choose firm fruit without soft spots.",
        "tip_hi": "मीठा और कुरकुरा; नरम दाग वाले फल न चुनें।",
    },
    "bitter_gourd": {
        "en": "Bitter gourd (karela)", "hi": "करेला",
        "calories_kcal": 17, "protein_g": 1.0, "carbohydrates_g": 3.7,
        "fat_g": 0.2, "fiber_g": 2.8, "sugar_g": 1.0, "sodium_mg": 5,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Uttar Pradesh, Maharashtra, Tamil Nadu",
        "tip_en": "Low calorie and high fibre; salt-water soaking reduces bitterness.",
        "tip_hi": "कम कैलोरी और अधिक फाइबर; नमक के पानी में भिगोने से कड़वाहट कम होती है।",
    },
    "mango": {
        "en": "Mango", "hi": "आम",
        "calories_kcal": 60, "protein_g": 0.8, "carbohydrates_g": 15.0,
        "fat_g": 0.4, "fiber_g": 1.6, "sugar_g": 13.7, "sodium_mg": 1,
        "saturated_fat_g": 0.09, "allergens": "None",
        "origin": "Maharashtra, Uttar Pradesh, Gujarat",
        "tip_en": "Sweet fruit; keep the portion small if you watch blood sugar.",
        "tip_hi": "मीठा फल; शुगर की निगरानी करते हैं तो मात्रा कम रखें।",
    },
    "strawberry": {
        "en": "Strawberry", "hi": "स्ट्रॉबेरी",
        "calories_kcal": 32, "protein_g": 0.7, "carbohydrates_g": 7.7,
        "fat_g": 0.3, "fiber_g": 2.0, "sugar_g": 4.9, "sodium_mg": 1,
        "saturated_fat_g": 0.02, "allergens": "None",
        "origin": "Maharashtra, Himachal Pradesh, Karnataka",
        "tip_en": "Low sugar for a fruit; rinse gently just before eating.",
        "tip_hi": "फल में कम शुगर; खाने से ठीक पहले हल्का धोएं।",
    },
    "okra": {
        "en": "Okra (bhindi)", "hi": "भिंडी",
        "calories_kcal": 33, "protein_g": 1.9, "carbohydrates_g": 7.5,
        "fat_g": 0.2, "fiber_g": 3.2, "sugar_g": 1.5, "sodium_mg": 7,
        "saturated_fat_g": 0.03, "allergens": "None",
        "origin": "Gujarat, Maharashtra, Andhra Pradesh",
        "tip_en": "High fibre; cook quickly to keep it crisp.",
        "tip_hi": "अधिक फाइबर; कुरकुरा रखने के लिए जल्दी पकाएं।",
    },
    "paneer": {
        "en": "Paneer", "hi": "पनीर",
        "calories_kcal": 296, "protein_g": 18.3, "carbohydrates_g": 3.4,
        "fat_g": 22.8, "fiber_g": 0, "sugar_g": 3.4, "sodium_mg": 22,
        "saturated_fat_g": 14.0, "allergens": "Milk",
        "origin": "Pan-Indian dairy preparation",
        "tip_en": "High protein but also high saturated fat; keep portions moderate.",
        "tip_hi": "उच्च प्रोटीन लेकिन संतृप्त वसा भी अधिक; मात्रा संतुलित रखें।",
    },
    "egg": {
        "en": "Egg", "hi": "अंडा",
        "calories_kcal": 155, "protein_g": 13.0, "carbohydrates_g": 1.1,
        "fat_g": 11.0, "fiber_g": 0, "sugar_g": 1.1, "sodium_mg": 124,
        "saturated_fat_g": 3.3, "allergens": "Egg",
        "origin": "Pan-Indian poultry",
        "tip_en": "Complete protein; cook thoroughly and avoid cracked shells.",
        "tip_hi": "संपूर्ण प्रोटीन; अच्छी तरह पकाएं और टूटे अंडों से बचें।",
    },
    "rice": {
        "en": "Cooked rice", "hi": "पका चावल",
        "calories_kcal": 130, "protein_g": 2.7, "carbohydrates_g": 28.2,
        "fat_g": 0.3, "fiber_g": 0.4, "sugar_g": 0.1, "sodium_mg": 1,
        "saturated_fat_g": 0.08, "allergens": "None",
        "origin": "Pan-Indian staple",
        "tip_en": "Pair with dal or vegetables to slow the glucose rise.",
        "tip_hi": "ग्लूकोज को धीमा करने के लिए दाल या सब्जी के साथ खाएं।",
    },
    "dal": {
        "en": "Dal (cooked lentils)", "hi": "दाल",
        "calories_kcal": 116, "protein_g": 7.6, "carbohydrates_g": 20.1,
        "fat_g": 0.6, "fiber_g": 5.0, "sugar_g": 1.0, "sodium_mg": 220,
        "saturated_fat_g": 0.1, "allergens": "None",
        "origin": "Pan-Indian staple",
        "tip_en": "Plant protein and fibre; sodium depends on added salt.",
        "tip_hi": "पौधे-आधारित प्रोटीन और फाइबर; सोडियम नमक पर निर्भर है।",
    },
    "roti": {
        "en": "Roti / chapati", "hi": "रोटी",
        "calories_kcal": 297, "protein_g": 9.7, "carbohydrates_g": 46.6,
        "fat_g": 7.5, "fiber_g": 6.5, "sugar_g": 1.5, "sodium_mg": 320,
        "saturated_fat_g": 1.0, "allergens": "Gluten",
        "origin": "Pan-Indian staple",
        "tip_en": "Whole-wheat roti gives more fibre than refined-flour bread.",
        "tip_hi": "गेहूं की रोटी मैदा ब्रेड की तुलना में अधिक फाइबर देती है।",
    },
    "vegetable": {
        "en": "Mixed vegetable (sabzi)", "hi": "मिश्रित सब्जी",
        "calories_kcal": 90, "protein_g": 2.5, "carbohydrates_g": 10.0,
        "fat_g": 4.5, "fiber_g": 3.0, "sugar_g": 3.5, "sodium_mg": 250,
        "saturated_fat_g": 0.6, "allergens": "None",
        "origin": "Pan-Indian home cooking",
        "tip_en": "Values vary a lot with oil and salt; this is a typical cooked sabzi.",
        "tip_hi": "तेल और नमक से मान बदलते हैं; यह सामान्य पकी सब्जी का अनुमान है।",
    },
    "bread": {
        "en": "Bread", "hi": "ब्रेड",
        "calories_kcal": 265, "protein_g": 9.0, "carbohydrates_g": 49.0,
        "fat_g": 3.2, "fiber_g": 2.7, "sugar_g": 5.0, "sodium_mg": 491,
        "saturated_fat_g": 0.7, "allergens": "Gluten",
        "origin": "Industrial bakery",
        "tip_en": "Often high in sodium; check the label for whole grain.",
        "tip_hi": "अक्सर सोडियम में उच्च; होल ग्रेन के लिए लेबल देखें।",
    },
    "spinach": {
        "en": "Spinach (palak)", "hi": "पालक",
        "calories_kcal": 23, "protein_g": 2.9, "carbohydrates_g": 3.6,
        "fat_g": 0.4, "fiber_g": 2.2, "sugar_g": 0.4, "sodium_mg": 79,
        "saturated_fat_g": 0.06, "allergens": "None",
        "origin": "Pan-Indian leafy green",
        "tip_en": "Rich in folate and iron; cook lightly to keep nutrients.",
        "tip_hi": "फोलेट और आयरन से भरपूर; पोषण बनाए रखने के लिए हल्का पकाएं।",
    },
    "idli": {
        "en": "Idli", "hi": "इडली",
        "calories_kcal": 130, "protein_g": 4.0, "carbohydrates_g": 26.0,
        "fat_g": 0.4, "fiber_g": 1.2, "sugar_g": 0.6, "sodium_mg": 190,
        "saturated_fat_g": 0.1, "allergens": "None",
        "origin": "South India",
        "tip_en": "Steamed and low fat; pair with sambar for protein and fibre.",
        "tip_hi": "भाप में बनी और कम वसा; प्रोटीन और फाइबर के लिए सांबर के साथ लें।",
    },
    "dosa": {
        "en": "Dosa", "hi": "डोसा",
        "calories_kcal": 168, "protein_g": 4.1, "carbohydrates_g": 29.0,
        "fat_g": 4.0, "fiber_g": 1.5, "sugar_g": 0.8, "sodium_mg": 210,
        "saturated_fat_g": 0.7, "allergens": "None",
        "origin": "South India",
        "tip_en": "Oil used on the tawa changes the fat value significantly.",
        "tip_hi": "तवे पर लगा तेल वसा का मान काफी बदल देता है।",
    },
    "samosa": {
        "en": "Samosa", "hi": "समोसा",
        "calories_kcal": 262, "protein_g": 4.0, "carbohydrates_g": 30.0,
        "fat_g": 14.0, "fiber_g": 2.0, "sugar_g": 1.0, "sodium_mg": 420,
        "saturated_fat_g": 3.5, "allergens": "Gluten",
        "origin": "Pan-Indian snack",
        "tip_en": "Deep-fried snack; an occasional food, not a daily staple.",
        "tip_hi": "तला हुआ नाश्ता; कभी-कभी खाएं, रोज़ नहीं।",
    },
}

ALIASES: dict[str, str] = {
    "bellpepper": "capsicum",
    "bell_pepper": "capsicum",
    "green_pepper": "capsicum",
    "shimla_mirch": "capsicum",
    "lady_finger": "okra",
    "bhindi": "okra",
    "karela": "bitter_gourd",
    "ber": "jujube",
    "chapati": "roti",
    "phulka": "roti",
    "lentils": "dal",
    "lentil": "dal",
    "cooked_rice": "rice",
    "boiled_egg": "egg",
    "palak": "spinach",
    "sabzi": "vegetable",
    "mixed_vegetable": "vegetable",
    "vegetables": "vegetable",
    "food_item": "",
    "food": "",
    "unknown": "",
}

_LOCAL_NAMES_HI = {key: value["hi"] for key, value in FOODS.items()}
_SEARCH_KEYS = list(FOODS.keys()) + list(ALIASES.keys())


@dataclass(frozen=True)
class LookupResult:
    key: str | None
    score: float
    label_en: str
    label_hi: str
    nutrition: NutritionData


def _clean(label: str) -> str:
    return (
        label.strip().lower()
        .replace("-", "_")
        .replace(" ", "_")
        .replace("(", "")
        .replace(")", "")
    )


def lookup_food(label: str) -> LookupResult:
    """RapidFuzz lookup with an explicit 80-point acceptance threshold."""
    cleaned = _clean(label)
    if cleaned in ALIASES and not ALIASES[cleaned]:
        return LookupResult(None, 0.0, label, label, _unavailable())

    direct_key = cleaned if cleaned in FOODS else ALIASES.get(cleaned)
    if direct_key and direct_key in FOODS:
        return _result_from_key(direct_key, 100.0, label)

    match = process.extractOne(
        cleaned,
        _SEARCH_KEYS,
        scorer=fuzz.WRatio,
        score_cutoff=80,
    )
    if not match:
        return LookupResult(None, 0.0, label, label, _unavailable())

    matched_key, score, _ = match
    key = matched_key if matched_key in FOODS else ALIASES.get(matched_key)
    if not key or key not in FOODS:
        return LookupResult(None, float(score), label, label, _unavailable())
    return _result_from_key(key, float(score), label)


def _result_from_key(key: str, score: float, original_label: str) -> LookupResult:
    food = FOODS[key]
    nutrition = NutritionData(
        calories_kcal=float(food["calories_kcal"]),
        protein_g=float(food["protein_g"]),
        carbohydrates_g=float(food["carbohydrates_g"]),
        fat_g=float(food["fat_g"]),
        fiber_g=float(food["fiber_g"]),
        sugar_g=float(food["sugar_g"]),
        sodium_mg=float(food["sodium_mg"]),
        saturated_fat_g=float(food["saturated_fat_g"]),
        available=True,
        allergens=str(food.get("allergens", "None")),
        regional_origin=str(food.get("origin", "")),
        local_produce_tip=str(food.get("tip_en", "")),
        local_produce_tip_hi=str(food.get("tip_hi", "")),
        fssai_note="",
    )
    return LookupResult(
        key=key,
        score=score,
        label_en=str(food["en"]),
        label_hi=str(food["hi"]),
        nutrition=nutrition,
    )


def _unavailable() -> NutritionData:
    return NutritionData(
        available=False,
        source="Not found in curated IFCT subset",
        allergens="Unknown",
        fssai_note="No verified nutrition record matched this food.",
    )


def localized_name(key: str | None, fallback: str, lang: LanguageCode) -> str:
    if key and key in FOODS:
        return str(FOODS[key]["hi" if lang == "hi" else "en"])
    if lang == "hi" and fallback in _LOCAL_NAMES_HI:
        return _LOCAL_NAMES_HI[fallback]
    return fallback


# ---------------------------------------------------------------------------
# Age-aware thresholds
# ---------------------------------------------------------------------------

AGE_THRESHOLDS: dict[AgeGroup, dict[str, float]] = {
    "Child": {"sodium": 300, "sugar": 10, "sat_fat": 4.0, "protein_goal": 5.0},
    "Adult": {"sodium": 400, "sugar": 15, "sat_fat": 5.0, "protein_goal": 5.0},
    "Elderly": {"sodium": 300, "sugar": 12, "sat_fat": 4.5, "protein_goal": 5.0},
}
AGE_PLURAL_EN: dict[AgeGroup, str] = {
    "Child": "children",
    "Adult": "adults",
    "Elderly": "older adults",
}
AGE_LABEL_HI: dict[AgeGroup, str] = {
    "Child": "बच्चों",
    "Adult": "वयस्कों",
    "Elderly": "बुजुर्गों",
}


def _risk(
    level: str,
    title_en: str,
    desc_en: str,
    title_hi: str,
    desc_hi: str,
    nutrient: str | None = None,
    value: float | None = None,
    threshold: float | None = None,
) -> HealthRisk:
    return HealthRisk(
        level=level,  # type: ignore[arg-type]
        title=title_en,
        description=desc_en,
        title_hi=title_hi,
        description_hi=desc_hi,
        nutrient=nutrient,
        value=value,
        threshold=threshold,
    )


def build_health_risks(
    nutrition: NutritionData,
    quality_class: QualityClass,
    confidence: float,
    age_group: AgeGroup,
    lang: LanguageCode,
) -> tuple[list[HealthRisk], float, str, str]:
    """Return risks, health score, status EN and status HI.

    The rules are deliberately simple and explainable. They are screening
    guidance, not medical advice.
    """
    thresholds = AGE_THRESHOLDS[age_group]
    risks: list[HealthRisk] = []
    score = 100.0

    if quality_class == "Rotten":
        penalty = 65 if confidence >= 0.7 else 40
        score -= penalty
        risks.append(
            _risk(
                "warning",
                "Do not eat",
                "Visible spoilage was detected. Discard this item; reheating does not make mouldy food safe.",
                "न खाएं",
                "खराब होने के संकेत मिले हैं। इसे फेंक दें; गर्म करने से फफूंद वाला भोजन सुरक्षित नहीं होता।",
            )
        )
    elif quality_class == "Uncertain":
        score = min(score, 55.0)
        risks.append(
            _risk(
                "caution",
                "Freshness unclear",
                "The model was not confident enough. Retake the photo in good light before deciding.",
                "ताजगी स्पष्ट नहीं",
                "मॉडल पर्याप्त निश्चित नहीं है। निर्णय से पहले अच्छी रोशनी में फोटो दोबारा लें।",
            )
        )

    if not nutrition.available:
        score = min(score, 70.0)
        risks.append(
            _risk(
                "caution",
                "Nutrition data unavailable",
                "No verified IFCT record matched this item, so calorie and nutrient values are not shown.",
                "पोषण डेटा उपलब्ध नहीं",
                "इस भोजन का IFCT रिकॉर्ड नहीं मिला, इसलिए कैलोरी और पोषक मान नहीं दिखाए गए हैं।",
            )
        )
        return risks, max(0.0, score), "Review", "जांचें"

    # Sodium ------------------------------------------------------------
    sodium_ratio = nutrition.sodium_mg / max(thresholds["sodium"], 1e-6)
    if nutrition.sodium_mg > thresholds["sodium"]:
        score -= min(30.0, (sodium_ratio - 1.0) * 30.0 + 10.0)
        risks.append(
            _risk(
                "warning",
                f"High sodium for {AGE_PLURAL_EN[age_group]}",
                f"{nutrition.sodium_mg:.0f} mg per 100 g is above the {thresholds['sodium']:.0f} mg screening limit for this age group.",
                f"{AGE_LABEL_HI[age_group]} के लिए अधिक सोडियम",
                f"प्रति 100 ग्राम {nutrition.sodium_mg:.0f} मिलीग्राम, इस आयु वर्ग की {thresholds['sodium']:.0f} मिलीग्राम सीमा से अधिक है।",
                nutrient="Sodium",
                value=nutrition.sodium_mg,
                threshold=thresholds["sodium"],
            )
        )

    # Free sugar --------------------------------------------------------
    sugar_ratio = nutrition.sugar_g / max(thresholds["sugar"], 1e-6)
    if nutrition.sugar_g > thresholds["sugar"]:
        score -= min(25.0, (sugar_ratio - 1.0) * 25.0 + 10.0)
        risks.append(
            _risk(
                "warning",
                f"High sugar for {AGE_PLURAL_EN[age_group]}",
                f"{nutrition.sugar_g:.1f} g free sugar per 100 g is above the {thresholds['sugar']:.0f} g screening limit.",
                f"{AGE_LABEL_HI[age_group]} के लिए अधिक शर्करा",
                f"प्रति 100 ग्राम {nutrition.sugar_g:.1f} ग्राम शर्करा, {thresholds['sugar']:.0f} ग्राम सीमा से अधिक है।",
                nutrient="Sugar",
                value=nutrition.sugar_g,
                threshold=thresholds["sugar"],
            )
        )

    # Saturated fat -----------------------------------------------------
    if nutrition.saturated_fat_g > thresholds["sat_fat"]:
        score -= min(20.0, (nutrition.saturated_fat_g / thresholds["sat_fat"]) * 12.0)
        risks.append(
            _risk(
                "caution",
                "High saturated fat",
                f"{nutrition.saturated_fat_g:.1f} g per 100 g is above the {thresholds['sat_fat']:.1f} g screening limit.",
                "अधिक संतृप्त वसा",
                f"प्रति 100 ग्राम {nutrition.saturated_fat_g:.1f} ग्राम, {thresholds['sat_fat']:.1f} ग्राम सीमा से अधिक है।",
                nutrient="Saturated fat",
                value=nutrition.saturated_fat_g,
                threshold=thresholds["sat_fat"],
            )
        )

    # Protein positives / risk for elderly -----------------------------
    if age_group in {"Child", "Elderly"} and nutrition.protein_g >= thresholds["protein_goal"]:
        risks.append(
            _risk(
                "safe",
                "Good protein source",
                f"{nutrition.protein_g:.1f} g protein per 100 g supports growth or helps maintain muscle.",
                "अच्छा प्रोटीन स्रोत",
                f"प्रति 100 ग्राम {nutrition.protein_g:.1f} ग्राम प्रोटीन विकास या मांसपेशियों के लिए सहायक है।",
            )
        )
    elif age_group == "Elderly" and nutrition.protein_g < thresholds["protein_goal"]:
        score -= 8.0
        risks.append(
            _risk(
                "caution",
                "Low protein for older adults",
                "Pair this item with a protein source such as dal, paneer, egg or curd.",
                "वृद्धजनों के लिए कम प्रोटीन",
                "इसके साथ दाल, पनीर, अंडा या दही जैसा प्रोटीन स्रोत लें।",
            )
        )

    if not risks:
        risks.append(
            _risk(
                "safe",
                f"Within screening limits for {AGE_PLURAL_EN[age_group]}",
                "Sodium, sugar and saturated fat are below the FSSAI/WHO screening thresholds used here.",
                f"{AGE_LABEL_HI[age_group]} के लिए सुरक्षित सीमा के भीतर",
                "सोडियम, शर्करा और संतृप्त वसा यहां प्रयुक्त FSSAI/WHO सीमाओं से कम हैं।",
            )
        )

    score = max(0.0, min(100.0, score))
    if score >= 80:
        status_en, status_hi = "Good", "अच्छा"
    elif score >= 55:
        status_en, status_hi = "Review", "जांचें"
    else:
        status_en, status_hi = "Avoid", "बचें"
    return risks, score, status_en, status_hi


def risks_for_language(risks: list[HealthRisk], lang: LanguageCode) -> list[HealthRisk]:
    """Return copies with the requested language in title/description."""
    if lang == "en":
        return risks
    translated: list[HealthRisk] = []
    for risk in risks:
        translated.append(
            risk.model_copy(
                update={"title": risk.title_hi, "description": risk.description_hi}
            )
        )
    return translated


def quality_grade(quality_class: QualityClass, quality_score: float) -> str:
    if quality_class == "Uncertain":
        return "?"
    if quality_class == "Rotten":
        return "C"
    return "A" if quality_score >= 85 else "B"


def build_fssai_note(nutrition: NutritionData, lang: LanguageCode) -> str:
    if not nutrition.available:
        return (
            "No verified IFCT record matched this item."
            if lang == "en"
            else "इस भोजन का सत्यापित IFCT रिकॉर्ड नहीं मिला।"
        )
    parts = [
        f"Sodium {nutrition.sodium_mg:.0f} mg/100 g",
        f"sugar {nutrition.sugar_g:.1f} g/100 g",
        f"saturated fat {nutrition.saturated_fat_g:.1f} g/100 g",
    ]
    if lang == "hi":
        return (
            f"{', '.join(parts)}। मान IFCT-आधारित सामान्य भाग हैं; "
            "तेल, नमक और पकाने के तरीके से बदल सकते हैं।"
        )
    return (
        f"{', '.join(parts)}. Values are typical IFCT-based portions and can "
        "change with oil, salt and cooking method."
    )
