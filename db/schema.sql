-- FitAI PostgreSQL schema. Canonical source: backend/app/models.py (SQLAlchemy).
-- Generated DDL for inspection / psql provisioning. The API creates tables idempotently on startup.


CREATE TABLE food_items (
	id VARCHAR(36) NOT NULL, 
	name_en VARCHAR(255) NOT NULL, 
	name_fa VARCHAR(255) NOT NULL, 
	aliases JSONB NOT NULL, 
	category VARCHAR(64) NOT NULL, 
	calories_per_100g FLOAT NOT NULL, 
	protein_per_100g FLOAT NOT NULL, 
	carbs_per_100g FLOAT NOT NULL, 
	fat_per_100g FLOAT NOT NULL, 
	fiber_per_100g FLOAT NOT NULL, 
	default_serving_name_en VARCHAR(128), 
	default_serving_name_fa VARCHAR(128), 
	default_serving_grams FLOAT, 
	source VARCHAR(32) NOT NULL, 
	usda_fdc_id BIGINT, 
	source_dataset VARCHAR(32), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_food_items_name_en ON food_items (name_en);


CREATE TABLE users (
	id VARCHAR(36) NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	password_hash VARCHAR(512) NOT NULL, 
	full_name VARCHAR(255), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_users_email ON users (email);


CREATE TABLE chat_sessions (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	language VARCHAR(8) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE INDEX ix_chat_sessions_user_id ON chat_sessions (user_id);


CREATE TABLE food_logs (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	logged_date DATE NOT NULL, 
	meal_type VARCHAR(16) NOT NULL, 
	image_path VARCHAR(512), 
	opencv_quality_meta JSONB, 
	items JSONB NOT NULL, 
	total_calories FLOAT NOT NULL, 
	total_protein_g FLOAT NOT NULL, 
	total_carbs_g FLOAT NOT NULL, 
	total_fat_g FLOAT NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE INDEX ix_food_logs_logged_date ON food_logs (logged_date);
CREATE INDEX ix_food_logs_user_id ON food_logs (user_id);


CREATE TABLE nutrition_plans (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	version INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	language VARCHAR(8) NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	daily_target_calories FLOAT, 
	daily_protein_g FLOAT, 
	daily_carbs_g FLOAT, 
	daily_fat_g FLOAT, 
	plan_data JSONB NOT NULL, 
	adaptation_reason TEXT, 
	ai_provider_used VARCHAR(32) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE INDEX ix_nutrition_plans_user_id ON nutrition_plans (user_id);


CREATE TABLE profiles (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	age INTEGER, 
	gender VARCHAR(16), 
	height_cm FLOAT, 
	current_weight_kg FLOAT, 
	target_weight_kg FLOAT, 
	activity_level VARCHAR(24), 
	fitness_goal VARCHAR(24), 
	dietary_preference VARCHAR(24), 
	allergies JSONB NOT NULL, 
	medical_conditions JSONB NOT NULL, 
	workout_location VARCHAR(24), 
	workout_days_per_week INTEGER, 
	bmi FLOAT, 
	bmr FLOAT, 
	tdee FLOAT, 
	target_calories FLOAT, 
	target_protein_g FLOAT, 
	target_carbs_g FLOAT, 
	target_fat_g FLOAT, 
	target_water_ml INTEGER, 
	onboarding_completed BOOLEAN NOT NULL, 
	language VARCHAR(8) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE UNIQUE INDEX ix_profiles_user_id ON profiles (user_id);


CREATE TABLE progress_logs (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	logged_date DATE NOT NULL, 
	weight_kg FLOAT, 
	body_fat_pct FLOAT, 
	waist_cm FLOAT, 
	water_ml INTEGER, 
	sleep_hours FLOAT, 
	energy_level INTEGER, 
	adherence_score INTEGER, 
	mood VARCHAR(16), 
	feedback_text TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_progress_user_date UNIQUE (user_id, logged_date), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE INDEX ix_progress_logs_user_id ON progress_logs (user_id);


CREATE TABLE workout_plans (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	version INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	language VARCHAR(8) NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	days_per_week INTEGER, 
	goal VARCHAR(64), 
	location VARCHAR(64), 
	plan_data JSONB NOT NULL, 
	adaptation_reason TEXT, 
	ai_provider_used VARCHAR(32) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE INDEX ix_workout_plans_user_id ON workout_plans (user_id);


CREATE TABLE chat_messages (
	id VARCHAR(36) NOT NULL, 
	session_id VARCHAR(36) NOT NULL, 
	role VARCHAR(16) NOT NULL, 
	content TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(session_id) REFERENCES chat_sessions (id)
);
CREATE INDEX ix_chat_messages_session_id ON chat_messages (session_id);


CREATE TABLE workout_completions (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	workout_plan_id VARCHAR(36), 
	completed_date DATE NOT NULL, 
	day_index INTEGER, 
	duration_minutes INTEGER, 
	perceived_difficulty INTEGER, 
	completed_exercises JSONB NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	FOREIGN KEY(workout_plan_id) REFERENCES workout_plans (id)
);
CREATE INDEX ix_workout_completions_user_id ON workout_completions (user_id);
CREATE INDEX ix_workout_completions_completed_date ON workout_completions (completed_date);
