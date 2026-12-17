"""Nutrition math — Python port of src/lib/nutrition/calculator.ts.

Single source of formulas (mirrored in TypeScript per AGENTS.md rule 4):
BMI, Mifflin-St Jeor BMR, TDEE, goal-adjusted target calories, macros, water.
"""
from __future__ import annotations

from .schemas import ComputedMetrics, ProfileInput


def _round(value: float, digits: int = 0) -> float:
    factor = 10**digits
    return round(value * factor) / factor


def calc_bmi(weight_kg: float, height_cm: float) -> float:
    m = height_cm / 100
    return _round(weight_kg / (m * m), 1)


def calc_bmr(weight_kg: float, height_cm: float, age: float, gender: str) -> int:
    base = 10 * weight_kg + 6.25 * height_cm - 5 * age
    if gender == "male":
        return round(base + 5)
    if gender == "female":
        return round(base - 161)
    return round(base - 78)


TDEE_MULTIPLIERS = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}


def calc_tdee(bmr: int, activity_level: str) -> int:
    return round(bmr * TDEE_MULTIPLIERS[activity_level])


def calc_target_calories(tdee: int, bmr: int, goal: str) -> int:
    if goal == "weight_loss":
        return max(round(bmr * 1.05), round(tdee - 500))
    if goal == "muscle_gain":
        return round(tdee + 300)
    if goal == "recomposition":
        return round(tdee - 150)
    if goal == "endurance":
        return round(tdee + 200)
    return round(tdee)


def calc_macros(target_calories: int, weight_kg: float, goal: str, preference: str) -> tuple[int, int, int]:
    if preference == "keto":
        protein_per_kg, fat_pct, carb_pct = 1.6, 0.70, 0.05
    elif goal in {"muscle_gain", "recomposition"}:
        protein_per_kg, fat_pct, carb_pct = 2.0, 0.25, 0.45
    else:
        protein_per_kg, fat_pct, carb_pct = 1.6, 0.28, 0.42

    protein = round(protein_per_kg * weight_kg)
    fat = round((target_calories * fat_pct) / 9)
    carbs = round((target_calories * carb_pct) / 4)
    remainder = target_calories - (protein * 4 + fat * 9 + carbs * 4)
    if preference != "keto":
        carbs = max(0, carbs + round(remainder / 4))
    return protein, carbs, fat


def calc_water_ml(weight_kg: float, activity_level: str) -> int:
    bonus = {
        "sedentary": 0,
        "light": 150,
        "moderate": 300,
        "active": 500,
        "very_active": 700,
    }[activity_level]
    return round((weight_kg * 33 + bonus) / 50) * 50


def compute_all_metrics(inp: ProfileInput) -> ComputedMetrics:
    bmi = calc_bmi(inp.current_weight_kg, inp.height_cm)
    bmr = calc_bmr(inp.current_weight_kg, inp.height_cm, inp.age, inp.gender)
    tdee = calc_tdee(bmr, inp.activity_level)
    target_calories = calc_target_calories(tdee, bmr, inp.fitness_goal)
    protein, carbs, fat = calc_macros(
        target_calories, inp.current_weight_kg, inp.fitness_goal, inp.dietary_preference
    )
    water = calc_water_ml(inp.current_weight_kg, inp.activity_level)
    return ComputedMetrics(
        bmi=bmi,
        bmr=bmr,
        tdee=tdee,
        target_calories=target_calories,
        target_protein_g=protein,
        target_carbs_g=carbs,
        target_fat_g=fat,
        target_water_ml=water,
    )
