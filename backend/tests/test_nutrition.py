from nutrition import (
    build_health_risks,
    localized_name,
    lookup_food,
    quality_grade,
    risks_for_language,
)


def test_exact_lookup_apple() -> None:
    result = lookup_food("apple")
    assert result.key == "apple"
    assert result.nutrition.available is True
    assert result.nutrition.calories_kcal == 52
    assert result.label_hi == "सेब"


def test_fuzzy_lookup_and_threshold() -> None:
    assert lookup_food("fresh_apple").key == "apple"
    assert lookup_food("tomatoo").key == "tomato"
    unknown = lookup_food("chocolate cake with ice cream")
    assert unknown.nutrition.available is False
    assert unknown.key is None


def test_age_specific_sodium_risk() -> None:
    nutrition = lookup_food("roti").nutrition  # 320 mg sodium / 100 g
    child_risks, score, _, _ = build_health_risks(
        nutrition, "Fresh", 0.95, "Child", "en"
    )
    assert any(risk.nutrient == "Sodium" for risk in child_risks)
    assert score < 100

    adult_risks, _, _, _ = build_health_risks(
        nutrition, "Fresh", 0.95, "Adult", "en"
    )
    # 320 mg is below the adult 400 mg screening threshold.
    assert not any(risk.nutrient == "Sodium" for risk in adult_risks)


def test_rotten_item_is_warning() -> None:
    nutrition = lookup_food("banana").nutrition
    risks, score, status, _ = build_health_risks(
        nutrition, "Rotten", 0.9, "Adult", "en"
    )
    assert risks[0].level == "warning"
    assert score < 50
    assert status == "Avoid"


def test_hindi_risk_copy() -> None:
    nutrition = lookup_food("apple").nutrition
    risks, _, _, _ = build_health_risks(
        nutrition, "Fresh", 0.9, "Adult", "hi"
    )
    hindi = risks_for_language(risks, "hi")
    assert hindi[0].title == hindi[0].title_hi
    assert localized_name("apple", "apple", "hi") == "सेब"


def test_quality_grades() -> None:
    assert quality_grade("Fresh", 92) == "A"
    assert quality_grade("Fresh", 70) == "B"
    assert quality_grade("Rotten", 10) == "C"
    assert quality_grade("Uncertain", 50) == "?"
