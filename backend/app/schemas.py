"""Request/response models. Field names mirror src/lib/types.ts."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Gender = Literal["male", "female", "other"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active", "very_active"]
FitnessGoal = Literal["weight_loss", "muscle_gain", "maintenance", "recomposition", "endurance"]
DietaryPreference = Literal[
    "standard", "vegetarian", "vegan", "keto", "mediterranean", "high_protein", "halal_iranian"
]
WorkoutLocation = Literal["gym", "home", "minimal_equipment"]


class ProfileInput(BaseModel):
    age: int = Field(ge=10, le=100)
    gender: Gender
    height_cm: float = Field(ge=100, le=230)
    current_weight_kg: float = Field(ge=30, le=300)
    target_weight_kg: float = Field(ge=30, le=300)
    activity_level: ActivityLevel
    fitness_goal: FitnessGoal
    dietary_preference: DietaryPreference
    allergies: list[str] = Field(default_factory=list)
    medical_conditions: list[str] = Field(default_factory=list)
    workout_location: WorkoutLocation
    workout_days_per_week: int = Field(ge=1, le=7)


class ComputedMetrics(BaseModel):
    bmi: float
    bmr: int
    tdee: int
    target_calories: int
    target_protein_g: int
    target_carbs_g: int
    target_fat_g: int
    target_water_ml: int


class UsdaFood(BaseModel):
    fdc_id: Optional[int] = None
    name_en: str
    calories_per_100g: float
    protein_per_100g: float
    carbs_per_100g: float
    fat_per_100g: float
    fiber_per_100g: float = 0.0
    source: Literal["usda_fdc"] = "usda_fdc"


class UsdaResolveRequest(BaseModel):
    names: list[str] = Field(min_length=1, max_length=20)


class UsdaResolvedEntry(BaseModel):
    query: str
    found: bool
    food: Optional[UsdaFood] = None


class CoachContext(BaseModel):
    name: str = ""
    language: Literal["en", "fa"] = "en"
    remaining_calories: Optional[int] = None
    today_calories: Optional[int] = None
    goal_label: str = "fitness"
    goal_label_fa: str = ""


class CoachChatRequest(BaseModel):
    messages: list[dict[str, str]] = Field(default_factory=list)
    context: CoachContext = Field(default_factory=CoachContext)


# --------------------------------------------------------------------- auth --
class SignupRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: Optional[str] = None


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: str
    email: str
    full_name: Optional[str] = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ------------------------------------------------------------------- foods --
class FoodLogItemIn(BaseModel):
    name_en: str
    name_fa: str = ""
    grams: float = 0
    serving_label: str = ""
    calories: float = 0
    protein_g: float = 0
    carbs_g: float = 0
    fat_g: float = 0
    confidence: float = 1
    nutrition_source: str = "ai_estimate"


class FoodLogCreate(BaseModel):
    logged_date: str
    meal_type: str
    items: list[FoodLogItemIn] = Field(default_factory=list)
    opencv_quality_meta: Optional[dict] = None
    notes: Optional[str] = None


# ------------------------------------------------------------------ plans --
class NutritionPlanCreate(BaseModel):
    title: str
    language: str = "fa"
    daily_target_calories: Optional[float] = None
    daily_protein_g: Optional[float] = None
    daily_carbs_g: Optional[float] = None
    daily_fat_g: Optional[float] = None
    plan_data: dict = Field(default_factory=dict)
    adaptation_reason: Optional[str] = None
    ai_provider_used: str = "mock"


class WorkoutPlanCreate(BaseModel):
    title: str
    language: str = "fa"
    days_per_week: Optional[int] = None
    goal: Optional[str] = None
    location: Optional[str] = None
    plan_data: dict = Field(default_factory=dict)
    adaptation_reason: Optional[str] = None
    ai_provider_used: str = "mock"


class WorkoutCompletionCreate(BaseModel):
    workout_plan_id: Optional[str] = None
    completed_date: str
    day_index: Optional[int] = None
    duration_minutes: Optional[int] = None
    perceived_difficulty: Optional[int] = None
    completed_exercises: list[str] = Field(default_factory=list)
    notes: Optional[str] = None


class ProgressLogUpsert(BaseModel):
    logged_date: str
    weight_kg: Optional[float] = None
    body_fat_pct: Optional[float] = None
    waist_cm: Optional[float] = None
    water_ml: Optional[int] = None
    sleep_hours: Optional[float] = None
    energy_level: Optional[int] = None
    adherence_score: Optional[int] = None
    mood: Optional[str] = None
    feedback_text: Optional[str] = None


class ProfileTargetsUpdate(BaseModel):
    target_calories: float
    target_protein_g: float
    target_carbs_g: float
    target_fat_g: float


class ChatSessionCreate(BaseModel):
    title: str = "New Chat"
    language: str = "fa"


class ChatMessageCreate(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str
