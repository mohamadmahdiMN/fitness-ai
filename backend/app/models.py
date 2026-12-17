"""PostgreSQL schema (SQLAlchemy models).

Plain PostgreSQL per PDF §4. Ownership is enforced in the API
layer: every user-owned row carries `user_id` and every query is scoped to the
JWT subject. JSON columns use JSONB on PostgreSQL (JSON elsewhere for tests).
Canonical DDL for humans: db/schema.sql (generated from these models).
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON

from .db import Base

JsonCol = lambda **kw: Column(JSON().with_variant(JSONB, "postgresql"), **kw)  # noqa: E731


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(512), nullable=False)
    full_name = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), unique=True, nullable=False, index=True)
    age = Column(Integer, nullable=True)
    gender = Column(String(16), nullable=True)
    height_cm = Column(Float, nullable=True)
    current_weight_kg = Column(Float, nullable=True)
    target_weight_kg = Column(Float, nullable=True)
    activity_level = Column(String(24), nullable=True)
    fitness_goal = Column(String(24), nullable=True)
    dietary_preference = Column(String(24), nullable=True)
    allergies = JsonCol(default=list, nullable=False)
    medical_conditions = JsonCol(default=list, nullable=False)
    workout_location = Column(String(24), nullable=True)
    workout_days_per_week = Column(Integer, nullable=True)
    bmi = Column(Float, nullable=True)
    bmr = Column(Float, nullable=True)
    tdee = Column(Float, nullable=True)
    target_calories = Column(Float, nullable=True)
    target_protein_g = Column(Float, nullable=True)
    target_carbs_g = Column(Float, nullable=True)
    target_fat_g = Column(Float, nullable=True)
    target_water_ml = Column(Integer, nullable=True)
    onboarding_completed = Column(Boolean, default=False, nullable=False)
    language = Column(String(8), default="fa", nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=_now, onupdate=_now, nullable=False)


class FoodItem(Base):
    __tablename__ = "food_items"

    id = Column(String(36), primary_key=True, default=_uuid)
    name_en = Column(String(255), unique=True, nullable=False, index=True)
    name_fa = Column(String(255), nullable=False)
    aliases = JsonCol(default=list, nullable=False)
    category = Column(String(64), default="general", nullable=False)
    calories_per_100g = Column(Float, nullable=False)
    protein_per_100g = Column(Float, default=0, nullable=False)
    carbs_per_100g = Column(Float, default=0, nullable=False)
    fat_per_100g = Column(Float, default=0, nullable=False)
    fiber_per_100g = Column(Float, default=0, nullable=False)
    default_serving_name_en = Column(String(128), nullable=True)
    default_serving_name_fa = Column(String(128), nullable=True)
    default_serving_grams = Column(Float, nullable=True)
    source = Column(String(32), default="local_curated", nullable=False)
    usda_fdc_id = Column(BigInteger, nullable=True)
    source_dataset = Column(String(32), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class FoodLog(Base):
    __tablename__ = "food_logs"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    logged_date = Column(Date, nullable=False, index=True)
    meal_type = Column(String(16), nullable=False)
    image_path = Column(String(512), nullable=True)
    opencv_quality_meta = JsonCol(nullable=True)
    items = JsonCol(default=list, nullable=False)
    total_calories = Column(Float, default=0, nullable=False)
    total_protein_g = Column(Float, default=0, nullable=False)
    total_carbs_g = Column(Float, default=0, nullable=False)
    total_fat_g = Column(Float, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class NutritionPlan(Base):
    __tablename__ = "nutrition_plans"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    version = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    language = Column(String(8), default="fa", nullable=False)
    title = Column(String(255), nullable=False)
    daily_target_calories = Column(Float, nullable=True)
    daily_protein_g = Column(Float, nullable=True)
    daily_carbs_g = Column(Float, nullable=True)
    daily_fat_g = Column(Float, nullable=True)
    plan_data = JsonCol(default=dict, nullable=False)
    adaptation_reason = Column(Text, nullable=True)
    ai_provider_used = Column(String(32), default="mock", nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class WorkoutPlan(Base):
    __tablename__ = "workout_plans"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    version = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    language = Column(String(8), default="fa", nullable=False)
    title = Column(String(255), nullable=False)
    days_per_week = Column(Integer, nullable=True)
    goal = Column(String(64), nullable=True)
    location = Column(String(64), nullable=True)
    plan_data = JsonCol(default=dict, nullable=False)
    adaptation_reason = Column(Text, nullable=True)
    ai_provider_used = Column(String(32), default="mock", nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class WorkoutCompletion(Base):
    __tablename__ = "workout_completions"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    workout_plan_id = Column(String(36), ForeignKey("workout_plans.id"), nullable=True)
    completed_date = Column(Date, nullable=False, index=True)
    day_index = Column(Integer, nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    perceived_difficulty = Column(Integer, nullable=True)
    completed_exercises = JsonCol(default=list, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class ProgressLog(Base):
    __tablename__ = "progress_logs"
    __table_args__ = (UniqueConstraint("user_id", "logged_date", name="uq_progress_user_date"),)

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    logged_date = Column(Date, nullable=False)
    weight_kg = Column(Float, nullable=True)
    body_fat_pct = Column(Float, nullable=True)
    waist_cm = Column(Float, nullable=True)
    water_ml = Column(Integer, nullable=True)
    sleep_hours = Column(Float, nullable=True)
    energy_level = Column(Integer, nullable=True)
    adherence_score = Column(Integer, nullable=True)
    mood = Column(String(16), nullable=True)
    feedback_text = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(255), default="New Chat", nullable=False)
    language = Column(String(8), default="fa", nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(String(36), primary_key=True, default=_uuid)
    session_id = Column(String(36), ForeignKey("chat_sessions.id"), nullable=False, index=True)
    role = Column(String(16), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_now, nullable=False)
