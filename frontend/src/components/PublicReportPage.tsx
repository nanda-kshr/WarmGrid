import { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  MapPin,
  Navigation,
  Phone,
  Search,
  Send,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Category, RescueRecord, Shelter, WeatherState } from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

const COPY = {
  en: {
    title: 'Report Someone or an Animal in Cold Danger',
    subtitle: 'Step-by-step rescue intake • Verified by NGO coordinators',
    stepLabels: ['1. What', '2. Where', '3. Details'],
    whatTitle: 'Who needs help?',
    personCold: 'Person in cold',
    injuredAnimal: 'Injured animal',
    animalCold: 'Animal in cold',
    whereTitle: 'Where are they?',
    useGps: 'Use my location',
    mapToggle: 'Pin on map',
    detailsTitle: 'Condition & details',
    descLabel: 'Describe condition & landmark',
    descPlaceholder: 'e.g. Elderly person shivering without blanket near India Gate...',
    exposureLabel: 'Exposure duration',
    addMore: 'Add more (photo, phone)',
    phoneLabel: 'Your phone (optional)',
    photoLabel: 'Photo (optional)',
    next: 'Continue',
    back: 'Back',
    submit: 'Submit Rescue Report',
    submitting: 'Submitting...',
    trackLink: 'Track a report',
    trackTitle: 'Track Report Status',
    trackPlaceholder: 'Enter tracking code (e.g. WR-8101)',
    trackBtn: 'Check Status',
    submittedTitle: 'Report Received',
    submittedSub: 'Save this tracking code to check rescue updates.',
    copyCode: 'Copy code',
    copied: 'Copied',
    submitAnother: 'Submit another report',
    hindiSampleBtn: 'Fill Hindi Demo Sample (India Gate)',
  },
  hi: {
    title: 'ठंड में फंसे व्यक्ति या घायल जानवर की सूचना दें',
    subtitle: 'दिल्ली एनसीआर विंटररेस्क्यू • एनजीओ समन्वयक जांच करेंगे',
    stepLabels: ['1. क्या', '2. कहाँ', '3. विवरण'],
    whatTitle: 'किसे मदद चाहिए?',
    personCold: 'ठंड में व्यक्ति',
    injuredAnimal: 'घायल जानवर',
    animalCold: 'ठंड में जानवर',
    whereTitle: 'वे कहाँ हैं?',
    useGps: 'मेरा स्थान उपयोग करें',
    mapToggle: 'मानचित्र पर चुनें',
    detailsTitle: 'स्थिति और विवरण',
    descLabel: 'स्थिति और पहचान लिखें',
    descPlaceholder: 'जैसे: इंडिया गेट के पास बुजुर्ग व्यक्ति ठंड में बेहोश...',
    exposureLabel: 'कितनी देर से ठंड में?',
    addMore: 'और जोड़ें (फ़ोटो, फ़ोन)',
    phoneLabel: 'फ़ोन नंबर (वैकल्पिक)',
    photoLabel: 'फ़ोटो जोड़ें (वैकल्पिक)',
    next: 'आगे बढ़ें',
    back: 'पीछे',
    submit: 'बचाव रिपोर्ट भेजें',
    submitting: 'भेजा जा रहा है...',
    trackLink: 'रिपोर्ट स्थिति देखें',
    trackTitle: 'रिपोर्ट स्थिति जांचें',
    trackPlaceholder: 'ट्रैकिंग कोड दर्ज करें (जैसे WR-8101)',
    trackBtn: 'जांचें',
    submittedTitle: 'रिपोर्ट प्राप्त हुई',
    submittedSub: 'स्थिति देखने के लिए यह ट्रैकिंग कोड सुरक्षित रखें।',
    copyCode: 'कोड कॉपी करें',
    copied: 'कॉपी हो गया',
    submitAnother: 'नई रिपोर्ट दर्ज करें',
    hindiSampleBtn: 'हिंदी डेमो उदाहरण भरें (इंडिया गेट)',
  },
};

const LANDMARKS = [
  { label: 'India Gate', lat: 28.6129, lon: 77.2295 },
  { label: 'Connaught Place', lat: 28.6315, lon: 77.2167 },
  { label: 'Kashmiri Gate', lat: 28.6675, lon: 77.2281 },
  { label: 'AIIMS Gate', lat: 28.5672, lon: 77.21 },
  { label: 'Anand Vihar', lat: 28.6475, lon: 77.3155 },
];

export function PublicReportPage() {
  const [lang, setLang] = useState<'en' | 'hi'>('hi');
  const t = COPY[lang];

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<Category>('PERSON_COLD');
  const [lat, setLat] = useState(28.613);
  const [lon, setLon] = useState(77.2296);
  const [locationLabel, setLocationLabel] = useState('India Gate, New Delhi');
  const [showMap, setShowMap] = useState(false);

  const [description, setDescription] = useState('');
  const [exposureHours, setExposureHours] = useState(4);
  const [showAddMore, setShowAddMore] = useState(false);
  const [phone, setPhone] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdReport, setCreatedReport] = useState<RescueRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const [idemKey, setIdemKey] = useState(() => `web-${crypto.randomUUID()}`);

  const [showTrackModal, setShowTrackModal] = useState(false);
  const [trackCodeInput, setTrackCodeInput] = useState('');
  const [tracked, setTracked] = useState<Record<string, unknown> | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);

  const [publicMap, setPublicMap] = useState<{
    weather?: WeatherState;
    shelters: Shelter[];
    mapItems: RescueRecord[];
  }>({ shelters: [], mapItems: [] });

  useEffect(() => {
    api
      .getPublicDashboard()
      .then((res) =>
        setPublicMap({
          weather: res.weather,
          shelters: res.shelters || [],
          mapItems: res.mapItems || [],
        })
      )
      .catch(() => {});
  }, [createdReport]);

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation unavailable — pick a landmark or open map.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)));
        setLon(Number(pos.coords.longitude.toFixed(5)));
        setLocationLabel('GPS Current Location');
        setError(null);
      },
      () => {
        setError('Could not read GPS — choose a landmark or pin on map.');
      }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 4) {
      setError('Please enter at least 4 characters describing the situation.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      let photoKey: string | undefined;
      let hasPhoto = false;
      if (photoFile) {
        hasPhoto = true;
        const presign = await api.presignPhoto(photoFile.name, photoFile.type || 'image/jpeg');
        photoKey = presign.photoKey;
        if (presign.uploadUrl) {
          await fetch(presign.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': photoFile.type || 'image/jpeg' },
            body: photoFile,
          });
        }
      }
      const res = await api.createReport(
        {
          category,
          description,
          exposureHours,
          phone,
          lat,
          lon,
          locationLabel,
          hasPhoto,
          photoKey,
          language: lang,
        },
        idemKey
      );
      setCreatedReport(res.report);
      setTrackCodeInput(res.report.trackingCode);
      setIdemKey(`web-${crypto.randomUUID()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTracked(null);
    if (!trackCodeInput.trim()) return;
    try {
      const res = await api.trackCode(trackCodeInput.trim());
      setTracked(res.item);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Not found');
    }
  };

  const copyTrackingCode = async () => {
    if (!createdReport) return;
    try {
      await navigator.clipboard.writeText(createdReport.trackingCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  // Full-screen confirmation screen
  if (createdReport) {
    return (
      <div className="max-w-xl mx-auto px-4 py-6">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-white">{t.submittedTitle}</h1>
            <p className="text-sm text-slate-400">{t.submittedSub}</p>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="text-2xl font-mono font-bold tracking-widest text-white">
              {createdReport.trackingCode}
            </div>
            <div className="flex items-center justify-center gap-3">
              <PriorityBadge band={createdReport.priorityBand} score={createdReport.priorityScore} />
              <button
                type="button"
                onClick={copyTrackingCode}
                className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold inline-flex items-center gap-2"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? t.copied : t.copyCode}
              </button>
            </div>
          </div>

          <div className="text-left bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="text-sm text-slate-200">{createdReport.translatedText}</div>
            <div className="text-sm text-slate-400">
              {createdReport.locationLabel} • {createdReport.translationSource}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreatedReport(null);
              setDescription('');
              setPhone('');
              setPhotoFile(null);
              setStep(1);
            }}
            className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-semibold text-slate-200"
          >
            {t.submitAnother}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-4 pb-28 sm:pb-6 space-y-4">
      {/* Header row with Language toggle top-right & Track link */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-base sm:text-2xl font-bold text-white leading-snug">{t.title}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
            <span>{t.subtitle}</span>
            <button
              type="button"
              onClick={() => setShowTrackModal(true)}
              className="min-h-[44px] inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 font-semibold underline"
            >
              <Search className="w-4 h-4" />
              {t.trackLink}
            </button>
          </div>
        </div>

        <div className="flex rounded-xl bg-slate-900 p-1 border border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold ${
              lang === 'en' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setLang('hi')}
            className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold ${
              lang === 'hi' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {/* 3-Step Indicator */}
      <div className="grid grid-cols-3 gap-2">
        {([1, 2, 3] as const).map((n, idx) => (
          <button
            key={n}
            type="button"
            onClick={() => setStep(n)}
            className={`min-h-[44px] px-2 rounded-xl border text-sm font-semibold transition ${
              step === n
                ? 'bg-cyan-500/15 border-cyan-400 text-cyan-300'
                : step > n
                  ? 'bg-slate-900 border-slate-700 text-slate-200'
                  : 'bg-slate-950 border-slate-800 text-slate-500'
            }`}
          >
            {t.stepLabels[idx]}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
        {/* STEP 1: WHAT */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white">{t.whatTitle}</h2>
            <div className="space-y-3">
              {(
                [
                  ['PERSON_COLD', t.personCold],
                  ['ANIMAL_INJURED', t.injuredAnimal],
                  ['ANIMAL_COLD', t.animalCold],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCategory(val)}
                  className={`w-full min-h-[56px] px-4 rounded-xl border text-left text-base font-semibold flex items-center justify-between transition ${
                    category === val
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span>{label}</span>
                  {category === val && <Check className="w-5 h-5 text-cyan-400" />}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setLang('hi');
                setCategory('PERSON_COLD');
                setDescription('इंडिया गेट के पास एक बुजुर्ग व्यक्ति ठंड में बेहोश पड़ा है, कंबल नहीं है');
                setLat(28.613);
                setLon(77.2296);
                setLocationLabel('India Gate Footpath');
                setPhone('+91-9871100199');
                setExposureHours(8);
                setStep(3);
              }}
              className="w-full min-h-[44px] text-sm text-cyan-400 hover:text-cyan-300 font-semibold underline text-left"
            >
              {t.hindiSampleBtn}
            </button>

            <div className="hidden sm:block pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base"
              >
                {t.next}
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: WHERE */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white">{t.whereTitle}</h2>

            <button
              type="button"
              onClick={handleUseLocation}
              className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2"
            >
              <Navigation className="w-5 h-5" />
              {t.useGps}
            </button>

            <div className="flex flex-wrap gap-2">
              {LANDMARKS.map((lm) => (
                <button
                  key={lm.label}
                  type="button"
                  onClick={() => {
                    setLat(lm.lat);
                    setLon(lm.lon);
                    setLocationLabel(lm.label);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-sm font-semibold ${
                    locationLabel === lm.label
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                      : 'border-slate-800 bg-slate-950 text-slate-300'
                  }`}
                >
                  {lm.label}
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="truncate text-slate-200">
                  {locationLabel} ({lat.toFixed(4)}, {lon.toFixed(4)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMap((v) => !v)}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-cyan-300 font-semibold shrink-0 inline-flex items-center gap-1"
              >
                {t.mapToggle}
                {showMap ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {showMap && (
              <LiveMap
                items={publicMap.mapItems}
                shelters={publicMap.shelters}
                weather={publicMap.weather}
                heightClass="h-[220px]"
                selectedPin={{ lat, lon }}
                onSelectPin={(newLat, newLon) => {
                  setLat(newLat);
                  setLon(newLon);
                  setLocationLabel(`${newLat.toFixed(4)}, ${newLon.toFixed(4)}`);
                }}
              />
            )}

            <div className="hidden sm:flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[48px] px-5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-semibold text-slate-200"
              >
                {t.back}
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 min-h-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/60 text-white font-bold text-base"
              >
                {t.next}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: DETAILS */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white">{t.detailsTitle}</h2>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-2" htmlFor="report-desc">
                {t.descLabel}
              </label>
              <textarea
                id="report-desc"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.descPlaceholder}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-base text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-2" htmlFor="exposure-hrs">
                {t.exposureLabel}
              </label>
              <select
                id="exposure-hrs"
                value={exposureHours}
                onChange={(e) => setExposureHours(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
              >
                <option value={0.5}>Just noticed (&lt; 1 hour)</option>
                <option value={2}>~2 hours</option>
                <option value={4}>~4 hours</option>
                <option value={8}>6+ hours / overnight</option>
              </select>
            </div>

            {/* Collapsed Add more (photo, phone) */}
            <div className="border border-slate-800 rounded-xl bg-slate-950">
              <button
                type="button"
                onClick={() => setShowAddMore((v) => !v)}
                className="w-full min-h-[44px] px-3 flex items-center justify-between text-sm font-semibold text-slate-200"
              >
                <span>{t.addMore}</span>
                {showAddMore ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showAddMore && (
                <div className="p-3 pt-0 space-y-3 border-t border-slate-800">
                  <div>
                    <label
                      className="block text-sm font-semibold text-slate-300 mb-1"
                      htmlFor="reporter-phone"
                    >
                      {t.phoneLabel}
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-3.5" />
                      <input
                        id="reporter-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91-98XXXXXXXX"
                        className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 pl-9 pr-3 text-sm text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      className="block text-sm font-semibold text-slate-300 mb-1"
                      htmlFor="photo-input"
                    >
                      {t.photoLabel}
                    </label>
                    <label className="flex items-center gap-3 min-h-[44px] px-3 rounded-xl bg-slate-900 border border-dashed border-slate-700 cursor-pointer">
                      <Camera className="w-4 h-4 text-cyan-400" />
                      <span className="text-sm text-slate-300 truncate">
                        {photoFile ? photoFile.name : 'Tap to attach photo'}
                      </span>
                      <input
                        id="photo-input"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-slate-950 border border-cyan-500/60 p-3 text-sm text-cyan-200">
                {error}
              </div>
            )}

            <div className="hidden sm:flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[48px] px-5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-semibold text-slate-200"
              >
                {t.back}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-base flex items-center justify-center gap-2"
              >
                <Send className="w-5 h-5" />
                {submitting ? t.submitting : t.submit}
              </button>
            </div>
          </div>
        )}

        {/* Phone sticky bottom action bar */}
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-slate-950/95 backdrop-blur border-t border-slate-800 p-3 flex gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="min-h-[48px] px-4 rounded-xl bg-slate-800 border border-slate-700 text-sm font-semibold text-slate-200"
            >
              {t.back}
            </button>
          )}
          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex-1 min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base"
            >
              {t.next}
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              onClick={() => setStep(3)}
              className="flex-1 min-h-[48px] rounded-xl bg-slate-800 border border-cyan-500/60 text-white font-bold text-base"
            >
              {t.next}
            </button>
          )}
          {step === 3 && (
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-base flex items-center justify-center gap-2"
            >
              <Send className="w-5 h-5" />
              {submitting ? t.submitting : t.submit}
            </button>
          )}
        </div>
      </form>

      {/* Track Report Modal */}
      {showTrackModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">{t.trackTitle}</h2>
              <button
                type="button"
                aria-label="Close track modal"
                onClick={() => setShowTrackModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleTrack} className="flex gap-2">
              <input
                value={trackCodeInput}
                onChange={(e) => setTrackCodeInput(e.target.value)}
                placeholder={t.trackPlaceholder}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-cyan-500 text-slate-950 text-sm font-bold"
              >
                {t.trackBtn}
              </button>
            </form>
            {trackError && <p className="text-sm text-slate-300">{trackError}</p>}
            {tracked && (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-sm space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-white">
                    {String(tracked.trackingCode)}
                  </span>
                  <span className="px-2 py-0.5 rounded-xl bg-cyan-950 text-cyan-300 text-sm font-semibold">
                    {String(tracked.status)}
                  </span>
                </div>
                <p className="text-slate-300">{String(tracked.translatedText || '')}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
