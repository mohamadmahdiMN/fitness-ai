import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScanLine, Search, Plus, Trash2, ChevronDown, Sparkles, Info } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useLanguageStore } from '@/store/languageStore';
import { useToastStore } from '@/store/toastStore';
import { processImage } from '@/lib/cv/imageProcessor';
import { getAIProvider, mockAI } from '@/lib/ai/provider';
import { resolveItems, searchCatalog, type ResolvedItem } from '@/lib/nutrition/resolver';
import { recognizeFoodImage } from '@/lib/api/client';
import { saveFoodLog, getFoodLogsForDate, deleteFoodLog, getDailyImageUrls } from '@/lib/services/foodLogs';
import type { MealType, FoodItem, FoodLog, Language, ImageQualityMeta } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Progress';
import { formatNumber, formatDate, todayStr } from '@/utils/formatters';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/lib/utils';

export function ScannerPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuthStore();
  const language = useLanguageStore((s) => s.language) as Language;
  const push = useToastStore((s) => s.push);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [hint, setHint] = useState('');
  const [scanning, setScanning] = useState(false);
  const [quality, setQuality] = useState<ImageQualityMeta | null>(null);
  const [items, setItems] = useState<ResolvedItem[]>([]);
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryFa, setSummaryFa] = useState('');
  const [healthTip, setHealthTip] = useState('');
  const [balance, setBalance] = useState(0);
  const [showQuality, setShowQuality] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogResults, setCatalogResults] = useState<FoodItem[]>([]);

  // diary state
  const [diaryDate, setDiaryDate] = useState(todayStr());
  const [diaryLogs, setDiaryLogs] = useState<FoodLog[]>([]);
  const [diaryUrls, setDiaryUrls] = useState<Record<string, string>>({});
  const [loadingDiary, setLoadingDiary] = useState(true);

  useEffect(() => { void loadDiary(); }, [diaryDate]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadDiary() {
    if (!user) return;
    setLoadingDiary(true);
    try {
      const logs = await getFoodLogsForDate(user.id, diaryDate);
      setDiaryLogs(logs);
      setDiaryUrls(await getDailyImageUrls(logs));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setLoadingDiary(false);
    }
  }

  function onFileChosen(f: File | null) {
    setFile(f);
    setItems([]);
    setQuality(null);
    if (f) {
      const reader = new FileReader();
      reader.onload = () => setPreview(reader.result as string);
      reader.readAsDataURL(f);
    } else {
      setPreview(null);
    }
  }

  async function analyze() {
    if (!file) return;
    setScanning(true);
    try {
      const processed = await processImage(file, language);
      setQuality(processed.meta);
      const bytes = new Uint8Array(await processed.blob.arrayBuffer());
      // Trained Food-101+CAFSD recognizer (FastAPI) proposes a label; a confident
      // proposal becomes extra context for the vision model, never a hard override.
      let effectiveHint = hint || null;
      const recognized = await recognizeFoodImage(processed.blob, hint || null);
      if (recognized && recognized.source === 'trained_model' && recognized.confidence >= 0.5) {
        const suggestion = `Local Food-101/CAFSD recognizer suggests: ${recognized.label} (${Math.round(recognized.confidence * 100)}%)`;
        effectiveHint = effectiveHint ? `${effectiveHint}. ${suggestion}` : suggestion;
      }
      let analysis;
      try {
        analysis = await getAIProvider().analyzeFoodImage(bytes, effectiveHint, language);
      } catch (aiError) {
        console.warn('[ai] food photo analysis failed; using the offline mock engine.', aiError);
        analysis = await mockAI.analyzeFoodImage(bytes, effectiveHint, language);
      }
      const resolved = await resolveItems(analysis.items);
      setItems(resolved);
      setSummaryEn(analysis.dish_summary_en);
      setSummaryFa(analysis.dish_summary_fa);
      setHealthTip(language === 'fa' ? analysis.health_tip_fa : analysis.health_tip_en);
      setBalance(analysis.meal_balance_score);
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    } finally {
      setScanning(false);
    }
  }

  function updateGrams(index: number, grams: number) {
    setItems((prev) => prev.map((it, i) => {
      if (i !== index) return it;
      const factor = it.grams > 0 ? grams / it.grams : 1;
      return {
        ...it,
        grams,
        calories: Math.round(it.calories * factor),
        protein_g: Math.round(it.protein_g * factor),
        carbs_g: Math.round(it.carbs_g * factor),
        fat_g: Math.round(it.fat_g * factor),
      };
    }));
  }

  async function addFromCatalog(food: FoodItem) {
    const resolved = await resolveItems([
      {
        name_en: food.name_en,
        name_fa: food.name_fa,
        estimated_grams: food.default_serving_grams ?? 100,
        serving_description_en: food.default_serving_name_en ?? `${food.default_serving_grams ?? 100} g`,
        serving_description_fa: food.default_serving_name_fa ?? `${food.default_serving_grams ?? 100} گرم`,
        confidence: 1,
        estimated_calories: Math.round(((food.calories_per_100g) * (food.default_serving_grams ?? 100)) / 100),
        estimated_protein_g: 0,
        estimated_carbs_g: 0,
        estimated_fat_g: 0,
      },
    ]);
    const item = resolved[0];
    item.protein_g = Math.round((food.protein_per_100g * item.grams) / 100);
    item.carbs_g = Math.round((food.carbs_per_100g * item.grams) / 100);
    item.fat_g = Math.round((food.fat_per_100g * item.grams) / 100);
    setItems((prev) => [...prev, item]);
    setCatalogOpen(false);
  }

  async function confirmLog() {
    if (!user || items.length === 0) return;
    try {
      const blob = preview ? await (await fetch(preview)).blob() : null;
      await saveFoodLog({
        userId: user.id,
        loggedDate: todayStr(),
        mealType,
        items: items.map((it) => ({
          name_en: it.resolved_name_en,
          name_fa: it.resolved_name_fa,
          grams: it.grams,
          serving_label: language === 'fa' ? it.serving_description_fa : it.serving_description_en,
          calories: it.calories,
          protein_g: it.protein_g,
          carbs_g: it.carbs_g,
          fat_g: it.fat_g,
          confidence: it.confidence,
          nutrition_source: it.nutrition_source,
        })),
        imageBlob: blob,
        qualityMeta: quality,
      });
      push(t('scanner.logged'));
      setItems([]);
      setFile(null);
      setPreview(null);
      setQuality(null);
      setDiaryDate(todayStr());
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    }
  }

  async function removeLog(id: string) {
    if (!user) return;
    try {
      await deleteFoodLog(user.id, id);
      setDiaryLogs((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      push(errorMessage(err, t('errors.generic')), 'error');
    }
  }

  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {
        const results = await searchCatalog(catalogQuery);
        if (!cancelled) setCatalogResults(results);
      } catch { /* ignore */ }
    }, 250);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [catalogQuery]);

  const totals = items.reduce(
    (a, it) => ({ calories: a.calories + it.calories, protein: a.protein + it.protein_g, carbs: a.carbs + it.carbs_g, fat: a.fat + it.fat_g }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const diaryTotals = diaryLogs.reduce(
    (a, l) => ({ calories: a.calories + l.total_calories, protein: a.protein + l.total_protein_g, carbs: a.carbs + l.total_carbs_g, fat: a.fat + l.total_fat_g }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const grouped = {
    breakfast: diaryLogs.filter((l) => l.meal_type === 'breakfast'),
    lunch: diaryLogs.filter((l) => l.meal_type === 'lunch'),
    dinner: diaryLogs.filter((l) => l.meal_type === 'dinner'),
    snack: diaryLogs.filter((l) => l.meal_type === 'snack'),
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">{t('scanner.title')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('scanner.subtitle')}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Upload & capture */}
        <Card>
          <CardContent className="p-5">
            <label className="group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-emerald-300/70 bg-gradient-to-b from-emerald-50/80 to-teal-50/40 p-8 text-center transition-all duration-300 hover:border-emerald-400 hover:shadow-glow dark:border-slate-700 dark:from-slate-800/40 dark:to-slate-800/20 dark:hover:border-emerald-600">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => onFileChosen(e.target.files?.[0] ?? null)}
              />
              {preview ? (
                <div className="relative">
                  <img src={preview} alt="meal" className="max-h-56 rounded-xl object-contain" />
                  {scanning && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-900/40 backdrop-blur-[1px]">
                      <div className="h-0.5 w-3/4 animate-[scanline_1.5s_ease-in-out_infinite] rounded bg-emerald-400 shadow-[0_0_12px_2px_rgba(16,185,129,0.8)]" />
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <span className="flex size-16 animate-float items-center justify-center rounded-3xl bg-gradient-brand text-white shadow-glow transition-transform duration-300 group-hover:scale-105">
                    <ScanLine className="size-8" />
                  </span>
                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{t('scanner.dropHere')}</span>
                </>
              )}
            </label>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('scanner.mealType')}</label>
                <Select value={mealType} onChange={(e) => setMealType(e.target.value as MealType)}>
                  {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((m) => (
                    <option key={m} value={m}>{t(`scanner.${m}`)}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('scanner.hint')}</label>
                <Input value={hint} onChange={(e) => setHint(e.target.value)} placeholder={t('scanner.hintPlaceholder')} />
              </div>
            </div>

            <Button className="mt-4 w-full" size="lg" loading={scanning} disabled={!file} onClick={analyze}>
              <Sparkles className="size-4" />
              {scanning ? t('scanner.scanning') : t('scanner.analyze')}
            </Button>

            {quality && (
              <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-3 dark:border-sky-800 dark:bg-sky-900/20">
                <button onClick={() => setShowQuality(!showQuality)} className="flex w-full items-center justify-between text-sm font-semibold text-sky-800 dark:text-sky-300">
                  <span className="flex items-center gap-1.5"><Info className="size-4" />{t('scanner.qualityDiagnostics')}</span>
                  <ChevronDown className={cn('size-4 transition-transform', showQuality && 'rotate-180')} />
                </button>
                <div className="mt-2 flex items-center gap-3">
                  <div className="text-2xl font-extrabold text-sky-700 dark:text-sky-300">{formatNumber(quality.quality_score, language)}</div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={quality.is_blurry ? 'amber' : 'emerald'}>{t('scanner.sharpness')}: {quality.is_blurry ? t('scanner.blurry') : t('scanner.sharp')}</Badge>
                    <Badge tone={quality.lighting_status === 'optimal' ? 'emerald' : 'indigo'}>
                      {t('scanner.lighting')}: {quality.lighting_status === 'too_dark' ? t('scanner.lightDark') : quality.lighting_status === 'overexposed' ? t('scanner.lightBright') : t('scanner.lightOptimal')}
                    </Badge>
                  </div>
                </div>
                {showQuality && (
                  <ul className="mt-2 space-y-1 text-xs text-sky-700 dark:text-sky-300">
                    {(language === 'fa' ? quality.tips_fa : quality.tips_en).map((tip, i) => (
                      <li key={i}>• {tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Analysis result */}
        <Card>
          <CardContent className="p-5">
            {items.length === 0 ? (
              <div className="flex h-full min-h-64 flex-col items-center justify-center text-center text-slate-400">
                <ScanLine className="mb-3 size-10" />
                <p className="text-sm">{t('scanner.detected')}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="font-bold">{language === 'fa' ? summaryFa : summaryEn}</h3>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                    <span>{t('scanner.balanceScore')}:</span>
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${balance * 10}%` }} />
                    </div>
                  </div>
                  {healthTip && (
                    <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                      {healthTip}
                    </div>
                  )}
                </div>

                {items.map((item, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold">{language === 'fa' ? item.resolved_name_fa : item.resolved_name_en}</div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={item.nutrition_source === 'local_db' ? 'emerald' : item.nutrition_source === 'usda_fdc' ? 'sky' : 'amber'}>
                          {t(`scanner.${item.nutrition_source === 'local_db' ? 'sourceLocal' : item.nutrition_source === 'usda_fdc' ? 'sourceUsda' : 'sourceAI'}`)}
                        </Badge>
                        <button onClick={() => setItems(prev => prev.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-500">
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {t('scanner.confidence')}: {formatNumber(Math.round(item.confidence * 100), language)}%
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="range"
                        min={10}
                        max={600}
                        step={10}
                        value={item.grams}
                        onChange={(e) => updateGrams(i, +e.target.value)}
                        className="flex-1 accent-emerald-600"
                      />
                      <span className="w-20 text-end text-xs font-semibold">{formatNumber(item.grams, language)} {t('common.grams')}</span>
                    </div>
                    <div className="mt-1.5 flex gap-1">
                      {[0.5, 1, 1.5, 2].map((f) => (
                        <button
                          key={f}
                          onClick={() => updateGrams(i, Math.round(item.estimated_grams * f))}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500 hover:bg-emerald-100 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-400"
                        >
                          {f}x
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1 text-center text-xs">
                      <NutriPill label="kcal" value={item.calories} />
                      <NutriPill label="P" value={item.protein_g} />
                      <NutriPill label="C" value={item.carbs_g} />
                      <NutriPill label="F" value={item.fat_g} />
                    </div>
                  </div>
                ))}

                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1" onClick={() => setCatalogOpen(true)}>
                    <Plus className="size-4" />
                    {t('scanner.addMissing')}
                  </Button>
                  <Button className="flex-1" onClick={confirmLog}>
                    {t('scanner.confirmLog')} ({formatNumber(totals.calories, language)} {t('common.kcal')})
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Diary */}
      <Card>
        <CardContent className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">{t('scanner.diary')}</h3>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={diaryDate}
                onChange={(e) => setDiaryDate(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:[color-scheme:dark]"
              />
            </div>
          </div>

          {profile && (
            <div className="mb-4 grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-800/60">
              <div><div className="text-xs text-slate-400">kcal</div><div className="font-bold">{formatNumber(diaryTotals.calories, language)}</div></div>
              <div><div className="text-xs text-slate-400">P</div><div className="font-bold text-indigo-600 dark:text-indigo-400">{formatNumber(diaryTotals.protein, language)}g</div></div>
              <div><div className="text-xs text-slate-400">C</div><div className="font-bold text-amber-600 dark:text-amber-400">{formatNumber(diaryTotals.carbs, language)}g</div></div>
              <div><div className="text-xs text-slate-400">F</div><div className="font-bold text-rose-600 dark:text-rose-400">{formatNumber(diaryTotals.fat, language)}g</div></div>
            </div>
          )}

          {loadingDiary ? (
            <Skeleton className="h-24" />
          ) : diaryLogs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">{t('scanner.noMeals')}</p>
          ) : (
            <div className="space-y-4">
              {(Object.entries(grouped) as [MealType, FoodLog[]][]).map(([meal, logs]) =>
                logs.length === 0 ? null : (
                  <div key={meal}>
                    <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">{t(`scanner.${meal}`)}</div>
                    <div className="space-y-2">
                      {logs.map((log) => (
                        <div key={log.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-2.5 dark:border-slate-800">
                          <div className="flex items-center gap-3">
                            {diaryUrls[log.id] ? (
                              <img src={diaryUrls[log.id]} alt="" className="size-11 rounded-lg object-cover" />
                            ) : (
                              <div className="flex size-11 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800">
                                <Search className="size-4 text-slate-400" />
                              </div>
                            )}
                            <div>
                              <div className="text-sm font-medium">
                                {log.items.map((it) => (language === 'fa' ? it.name_fa : it.name_en)).join(' + ')}
                              </div>
                              <div className="text-xs text-slate-400">
                                {formatNumber(log.total_calories, language)} {t('common.kcal')} · {formatDate(log.logged_date, language)}
                              </div>
                            </div>
                          </div>
                          <button onClick={() => removeLog(log.id)} className="p-1.5 text-slate-400 hover:text-rose-500" title={t('scanner.deleteLog')}>
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Catalog modal */}
      <Modal open={catalogOpen} onClose={() => setCatalogOpen(false)} title={t('scanner.manualAdd')}>
        <div className="relative mb-3">
          <Search className="absolute top-3 size-4 text-slate-400 start-3" />
          <Input value={catalogQuery} onChange={(e) => setCatalogQuery(e.target.value)} placeholder={t('scanner.manualSearch')} className="ps-9" />
        </div>
        <div className="max-h-80 space-y-1.5 overflow-y-auto">
          {catalogResults.map((food) => (
            <button
              key={food.id}
              onClick={() => addFromCatalog(food)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-start text-sm transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
            >
              <span>{language === 'fa' ? food.name_fa : food.name_en}</span>
              <span className="text-xs text-slate-400">{formatNumber(food.calories_per_100g, language)} kcal/100g</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}

function NutriPill({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 py-1 dark:bg-slate-800">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="text-xs font-bold">{Math.round(value)}</div>
    </div>
  );
}
