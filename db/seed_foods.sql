/*
# Seed bilingual (EN/FA) food database - 70 items (plain PostgreSQL)

Populates `food_items` with 70 curated foods: Iranian dishes, breads/dairy,
and global staples, with realistic per-100g macros and local serving sizes.
Idempotent: ON CONFLICT (name_en) DO NOTHING — safe to re-run.
Applied by backend/scripts/seed.py (or directly: psql "$DATABASE_URL" -f db/seed_foods.sql).
Prerequisite: tables exist (backend init_db / db/schema.sql).
*/

CREATE UNIQUE INDEX IF NOT EXISTS idx_food_items_name_en_unique ON food_items (name_en);

INSERT INTO food_items
  (name_en, name_fa, aliases, category, calories_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, fiber_per_100g, default_serving_name_en, default_serving_name_fa, default_serving_grams)
VALUES
  -- Iranian stews & mixed dishes
  ('Ghormeh Sabzi', 'قرمه سبزی', '["ghormeh sabzi","qormeh sabzi","خرمش","قرمه‌سبزی"]', 'iranian_main', 115, 6.5, 7.0, 6.8, 3.0, 'Bowl with rice', 'کاسه با برنج', 350),
  ('Gheimeh', 'خورشت قیمه', '["gheymeh","qeymeh","قیمه"]', 'iranian_main', 130, 6.0, 10.0, 6.5, 2.8, 'Bowl', 'کاسه', 320),
  ('Chelo Kabab Koobideh', 'چلوکباب کوبیده', '["kabab koobideh","kebab kubideh","کباب کوبیده"]', 'iranian_main', 190, 10.0, 18.0, 8.5, 1.0, '1 skewer with rice', 'یک سیخ با برنج', 400),
  ('Joojeh Kabab', 'جوجه‌کباب', '["joojeh kabab","juje kabab","chicken kebab","جوجه کباب"]', 'iranian_main', 165, 14.0, 14.0, 5.5, 1.0, '1 skewer with rice', 'یک سیخ با برنج', 380),
  ('Zereshk Polo ba Morgh', 'زرشک‌پلو با مرغ', '["zereshk polo","barberry rice with chicken","زرشک پلو"]', 'iranian_main', 175, 9.5, 22.0, 5.5, 1.6, 'Plate', 'پرس', 400),
  ('Tahchin', 'ته‌چین', '["tah chin","tahchine","ته چین"]', 'iranian_main', 210, 8.0, 26.0, 8.0, 1.0, 'Slice', 'برش', 250),
  ('Fesenjan', 'فسنجان', '["fesenjoon","fesjun","فسنجون"]', 'iranian_main', 240, 7.5, 9.0, 19.0, 2.0, 'Bowl', 'کاسه', 280),
  ('Ash Reshteh', 'آش رشته', '["ash-e reshteh","ash reshteh","آش رشته"]', 'iranian_main', 95, 4.0, 13.0, 3.0, 3.5, 'Bowl', 'کاسه', 400),
  ('Mirza Ghasemi', 'میرزا قاسمی', '["mirza ghasemi","mirza qasemi","میرزا قاسمی"]', 'iranian_starter', 145, 4.5, 8.0, 11.0, 2.5, 'Small dish', 'دیش کوچک', 150),
  ('Kashke Bademjan', 'کشک بادمجان', '["kashk-e bademjan","eggplant dip","کشک بادمجون"]', 'iranian_starter', 165, 4.0, 7.5, 13.0, 3.0, 'Small dish', 'دیش کوچک', 130),
  ('Kotlet', 'کتلت', '["cutlet","kotlet","کتلت"]', 'iranian_main', 240, 9.0, 15.0, 15.5, 1.2, '2 pieces', '۲ عدد', 120),
  ('Kuku Sabzi', 'کوکو سبزی', '["kookoo sabzi","herb frittata","کوکو سبزی"]', 'iranian_main', 175, 7.0, 6.0, 13.0, 2.0, '2 slices', '۲ برش', 120),
  ('Adas Polo', 'عدس‌پلو', '["adas polow","lentil rice","عدس پلو"]', 'iranian_main', 160, 6.0, 26.0, 3.5, 3.0, 'Plate', 'پرس', 350),
  ('Loobia Polo', 'لوبیا پلو', '["loobia polow","green bean rice","لوبیا پلو"]', 'iranian_main', 165, 5.5, 25.0, 5.0, 2.5, 'Plate', 'پرس', 350),
  ('Baghali Polo ba Mahiche', 'باقالی پلو با ماهیچه', '["baghali polo","dill rice with lamb shank","باقالی پلو"]', 'iranian_main', 195, 10.0, 21.0, 8.0, 2.5, 'Plate', 'پرس', 420),
  ('Kabab Barg', 'کباب برگ', '["kabab barreh","fillet kebab","کباب برگ"]', 'iranian_main', 200, 16.0, 14.0, 9.0, 0.8, '1 skewer with rice', 'یک سیخ با برنج', 380),
  ('Shami', 'شامی', '["shami kabab","شامی"]', 'iranian_main', 225, 10.0, 14.0, 13.5, 1.5, '2 pieces', '۲ عدد', 110),
  ('Kaleh Pacheh', 'کله پاچه', '["kale pache","کله‌پاچه"]', 'iranian_main', 190, 14.0, 2.0, 14.0, 0, 'Portion', 'پرس', 300),
  ('Halim', 'حلیم', '["haleem","halim gandom","حلیم گندم"]', 'iranian_breakfast', 130, 5.5, 19.0, 3.5, 2.0, 'Bowl', 'کاسه', 350),
  ('Adasi', 'عدسی', '["adasi","lentil stew","عدسی"]', 'iranian_breakfast', 90, 5.0, 13.0, 2.0, 3.5, 'Bowl', 'کاسه', 300),
  ('Omelette Irani', 'املت ایرانی', '["persian omelette","tomato omelette","املت"]', 'iranian_breakfast', 135, 7.0, 5.0, 9.5, 1.0, '2 eggs worth', 'معادل ۲ تخم‌مرغ', 180),
  -- Breads & grains
  ('Sangak Bread', 'نان سنگک', '["sangak","نان سنگک"]', 'bread', 270, 9.0, 52.0, 2.0, 3.0, '1 piece', 'یک تکه', 90),
  ('Barbari Bread', 'نان بربری', '["barbari","نان بربری"]', 'bread', 285, 8.5, 55.0, 2.8, 2.3, '1 piece', 'یک تکه', 100),
  ('Lavash Bread', 'نان لواش', '["lavash","نان لواش"]', 'bread', 285, 9.0, 57.0, 2.0, 2.0, '1 sheet', 'یک لایه', 40),
  ('White Rice (cooked)', 'برنج سفید پخته', '["rice","chelo","برنج","چلو"]', 'grain', 130, 2.7, 28.0, 0.3, 0.4, 'Plate', 'پرس', 200),
  ('Brown Rice (cooked)', 'برنج قهوه‌ای پخته', '["brown rice","برنج قهوه ای"]', 'grain', 123, 2.7, 25.6, 1.0, 1.6, 'Plate', 'پرس', 200),
  ('Oats (dry)', 'جو دوسر', '["oats","oatmeal","جو پرک"]', 'grain', 389, 16.9, 66.3, 6.9, 10.6, 'Bowl (dry)', 'کاسه (خشک)', 60),
  ('Pasta (cooked)', 'پاستا پخته', '["pasta","spaghetti","ماکارونی","پاستا"]', 'grain', 158, 5.8, 30.9, 0.9, 1.8, 'Plate', 'پرس', 220),
  ('Shirin Polo', 'شیرین پلو', '["shirin polow","sweet rice","شیرین پلو"]', 'iranian_main', 195, 5.0, 32.0, 5.5, 1.2, 'Plate', 'پرس', 320),
  -- Proteins
  ('Grilled Chicken Breast', 'سینه مرغ گریل', '["chicken breast","grilled chicken","سینه مرغ"]', 'protein', 165, 31.0, 0.0, 3.6, 0, '1 fillet', 'یک فیله', 150),
  ('Boiled Egg', 'تخم‌مرغ آب‌پز', '["egg","boiled egg","تخم مرغ"]', 'protein', 155, 13.0, 1.1, 10.6, 0, '1 egg', 'یک عدد', 50),
  ('Salmon (grilled)', 'سالمون گریل', '["salmon","سالمون"]', 'protein', 208, 20.4, 0.0, 13.4, 0, '1 fillet', 'یک فیله', 150),
  ('White Fish (grilled)', 'ماهی سفید گریل', '["white fish","fish","ماهی"]', 'protein', 128, 22.0, 0.0, 4.0, 0, '1 fillet', 'یک فیله', 150),
  ('Beef Mince (lean, cooked)', 'گوشت چرخ‌کرده کم‌چرب', '["ground beef","mince","گوشت چرخ کرده"]', 'protein', 230, 26.0, 0.0, 14.0, 0, 'Portion', 'پرس', 120),
  ('Whey Protein', 'پروتئین وی', '["whey","protein powder","وی"]', 'protein', 375, 78.0, 8.0, 3.5, 1.0, '1 scoop', 'یک اسکوپ', 30),
  ('Canned Tuna (in water)', 'تن ماهی', '["tuna","canned tuna","تن"]', 'protein', 116, 25.5, 0.0, 1.0, 0, '1 can', 'یک قوطی', 120),
  ('Lentils (cooked)', 'عدس پخته', '["lentils","lentil","عدس"]', 'legume', 116, 9.0, 20.0, 0.4, 7.9, 'Cup', 'پیمانه', 200),
  ('Chickpeas (cooked)', 'نخود پخته', '["chickpeas","نخود"]', 'legume', 164, 8.9, 27.4, 2.6, 7.6, 'Cup', 'پیمانه', 180),
  ('Red Kidney Beans (cooked)', 'لوبیا قرمز پخته', '["kidney beans","لوبیا قرمز"]', 'legume', 127, 8.7, 22.8, 0.5, 6.4, 'Cup', 'پیمانه', 180),
  -- Dairy
  ('Greek Yogurt', 'ماست یونانی', '["greek yogurt","yogurt","ماست"]', 'dairy', 59, 10.0, 3.6, 0.4, 0, 'Cup', 'پیمانه', 170),
  ('Doogh', 'دوغ', '["doogh","دوغ"]', 'dairy', 35, 1.8, 3.5, 1.5, 0, 'Glass', 'لیوان', 250),
  ('Mast-o-Khiar', 'ماست و خیار', '["mast o khiar","yogurt cucumber","ماست و خیار"]', 'dairy', 65, 4.0, 5.0, 2.8, 0.5, 'Bowl', 'کاسه', 200),
  ('Feta Cheese / Paneer Irani', 'پنیر ایرانی', '["feta","paneer irani","پنیر"]', 'dairy', 260, 14.0, 4.0, 21.0, 0, '2 slices', '۲ برش', 50),
  ('Milk (low-fat)', 'شیر کم‌چرب', '["milk","شیر"]', 'dairy', 42, 3.4, 5.0, 1.0, 0, 'Glass', 'لیوان', 250),
  -- Fruits
  ('Banana', 'موز', '["banana","موز"]', 'fruit', 89, 1.1, 22.8, 0.3, 2.6, '1 medium', 'یک عدد متوسط', 120),
  ('Apple', 'سیب', '["apple","سیب"]', 'fruit', 52, 0.3, 13.8, 0.2, 2.4, '1 medium', 'یک عدد متوسط', 180),
  ('Orange', 'پرتقال', '["orange","پرتقال"]', 'fruit', 47, 0.9, 11.8, 0.1, 2.4, '1 medium', 'یک عدد متوسط', 150),
  ('Watermelon', 'هندوانه', '["watermelon","هندوانه"]', 'fruit', 30, 0.6, 7.6, 0.2, 0.4, 'Slice', 'برش', 280),
  ('Grapes', 'انگور', '["grapes","انگور"]', 'fruit', 69, 0.7, 18.1, 0.2, 0.9, 'Cup', 'پیمانه', 150),
  ('Dates (Khorma)', 'خرما', '["dates","khorma","خرما"]', 'fruit', 277, 1.8, 75.0, 0.2, 6.7, '3 pieces', '۳ عدد', 30),
  ('Avocado', 'آووکادو', '["avocado","آووکادو"]', 'fruit', 160, 2.0, 8.5, 14.7, 6.7, 'Half', 'نصف', 100),
  -- Vegetables & salads
  ('Mixed Salad', 'سالاد فصل', '["salad","سالاد"]', 'vegetable', 20, 1.2, 3.5, 0.2, 1.5, 'Bowl', 'کاسه', 200),
  ('Shirazi Salad', 'سالاد شیرازی', '["shirazi salad","سالاد شیرازی"]', 'vegetable', 32, 1.0, 5.5, 0.9, 1.3, 'Bowl', 'کاسه', 180),
  ('Cucumber', 'خیار', '["cucumber","خیار"]', 'vegetable', 15, 0.7, 3.6, 0.1, 0.5, '1 medium', 'یک عدد', 150),
  ('Tomato', 'گوجه فرنگی', '["tomato","گوجه"]', 'vegetable', 18, 0.9, 3.9, 0.2, 1.2, '1 medium', 'یک عدد', 120),
  ('Cooked Vegetables (Sabzi)', 'سبزی پلویی', '["herbs","sabzi","سبزی"]', 'vegetable', 45, 2.5, 6.0, 1.2, 3.0, 'Side', 'پیش‌غذا', 120),
  ('Roasted Eggplant', 'بادمجان سرخ‌شده', '["eggplant","aubergine","بادمجان"]', 'vegetable', 120, 1.2, 8.0, 9.0, 3.5, 'Side', 'پیش‌غذا', 120),
  -- Nuts & seeds
  ('Almonds', 'بادام', '["almonds","بادام"]', 'nuts', 579, 21.2, 21.6, 49.9, 12.5, 'Small handful', 'مشتی کوچک', 28),
  ('Walnuts', 'گردو', '["walnuts","گردو"]', 'nuts', 654, 15.2, 13.7, 65.2, 6.7, '3 halves', '۳ مغز', 20),
  ('Pistachios', 'پسته', '["pistachios","پسته"]', 'nuts', 560, 20.2, 27.2, 45.3, 10.3, 'Small handful', 'مشتی کوچک', 28),
  ('Pumpkin Seeds', 'تخمه کدو', '["pumpkin seeds","tokhme kadoo","تخمه"]', 'nuts', 559, 30.2, 10.7, 49.0, 6.0, 'Small handful', 'مشتی کوچک', 25),
  -- Fast food & global
  ('Pizza', 'پیتزا', '["pizza","پیتزا"]', 'fast_food', 266, 11.0, 33.0, 10.0, 2.3, '2 slices', '۲ برش', 190),
  ('Burger', 'برگر', '["burger","hamburger","برگر"]', 'fast_food', 254, 13.0, 24.0, 12.0, 1.5, '1 burger', 'یک عدد', 200),
  ('French Fries', 'سیب‌زمینی سرخ‌کرده', '["fries","chips","سیب زمینی سرخ کرده"]', 'fast_food', 312, 3.4, 41.0, 15.0, 3.8, 'Medium portion', 'پورت متوسط', 150),
  ('Sandwich (chicken)', 'ساندویچ مرغ', '["chicken sandwich","ساندویچ مرغ"]', 'fast_food', 230, 12.0, 26.0, 8.0, 1.8, '1 sandwich', 'یک عدد', 220),
  -- Snacks & sweets
  ('Sohaan Asali', 'سوهان عسلی', '["sohan","سوهان"]', 'sweet', 480, 6.0, 55.0, 26.0, 1.5, '2 pieces', '۲ عدد', 40),
  ('Zoolbia & Bamieh', 'زولبیا و بامیه', '["zoolbia","bamieh","زولبیا"]', 'sweet', 420, 3.0, 60.0, 19.0, 0.8, '3 pieces', '۳ عدد', 60),
  ('Gaz', 'گز', '["gaz (nougat)","نوقا","گز"]', 'sweet', 400, 5.0, 70.0, 11.0, 1.0, '2 pieces', '۲ عدد', 40),
  ('Ranginak', 'رنگینک', '["ranginak","رنگینک"]', 'sweet', 435, 5.5, 55.0, 22.0, 3.0, '2 pieces', '۲ عدد', 50),
  ('Dark Chocolate', 'شکلات تلخ', '["dark chocolate","شکلات"]', 'sweet', 546, 4.9, 61.0, 31.0, 7.8, '2 squares', '۲ مربع', 20),
  ('Ice Cream', 'بستنی', '["ice cream","بستنی"]', 'sweet', 207, 3.5, 24.0, 11.0, 0.7, '2 scoops', '۲ اسکوپ', 130),
  ('Potato Chips', 'چیپس سیب‌زمینی', '["chips","crisps","چیپس"]', 'snack', 536, 7.0, 53.0, 34.0, 4.8, 'Small bag', 'پاکت کوچک', 30),
  ('Popcorn (plain)', 'پاپ‌کورن', '["popcorn","پاپ کورن"]', 'snack', 387, 12.0, 78.0, 4.5, 15.0, 'Bowl', 'کاسه', 30),
  -- Drinks
  ('Tea (unsweetened)', 'چای ساده', '["tea","چای"]', 'drink', 1, 0, 0.1, 0, 0, 'Cup', 'استکان', 100),
  ('Cola Drink', 'نوشابه', '["cola","soda","نوشابه"]', 'drink', 42, 0, 10.6, 0, 0, 'Can', 'قوطی', 330),
  ('Fresh Orange Juice', 'آب پرتقال طبیعی', '["orange juice","آب پرتقال"]', 'drink', 45, 0.7, 10.4, 0.2, 0.2, 'Glass', 'لیوان', 250)
ON CONFLICT (name_en) DO NOTHING;