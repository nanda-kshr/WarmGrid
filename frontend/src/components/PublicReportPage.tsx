import { useEffect, useState } from 'react';
import { Camera, CheckCircle2, MapPin, Navigation, Phone, Search, Send } from 'lucide-react';
import { api } from '../api';
import type { Category, RescueRecord, Shelter, WeatherState } from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

const COPY = {
  en: {
    title: 'Report Someone or an Animal in Cold Danger',
    subtitle: 'Delhi NCR WinterRescue Dispatch • Reports are verified by NGO coordinators',
    category: 'Who needs help?',
    personCold: 'Person in cold',
    injuredAnimal: 'Injured animal',
    animalCold: 'Animal in cold',
    descLabel: 'Describe condition & exact landmark',
    descPlaceholder: 'e.g. Elderly person shivering without blanket near India Gate footpath...',
    exposureLabel: 'How long exposed to cold?',
    phoneLabel: 'Your phone (optional, helps coordinator verify)',
    photoLabel: 'Photo (optional)',
    locationLabel: 'Pin exact spot on map or use GPS',
    useGps: 'Use my location',
    submit: 'Submit Rescue Report',
    submitting: 'Submitting...',
    trackTitle: 'Track a Report',
    trackPlaceholder: 'Enter tracking code (e.g. WR-8101)',
    trackBtn: 'Check Status',
    submittedTitle: 'Report Received — Save Your Tracking Code',
    hindiSampleBtn: 'Fill Hindi Demo Sample (India Gate)',
  },
  hi: {
    title: 'ठंड में फंसे व्यक्ति या घायल जानवर की सूचना दें',
    subtitle: 'दिल्ली एनसीआर विंटररेस्क्यू • एनजीओ समन्वयक आपकी रिपोर्ट की जांच करेंगे',
    category: 'किसे मदद चाहिए?',
    personCold: 'ठंड में व्यक्ति',
    injuredAnimal: 'घायल जानवर',
    animalCold: 'ठंड में जानवर',
    descLabel: 'स्थिति और आसपास की पहचान लिखें',
    descPlaceholder: 'जैसे: इंडिया गेट के पास एक बुजुर्ग व्यक्ति ठंड में बेहोश पड़ा है...',
    exposureLabel: 'कितनी देर से ठंड में हैं?',
    phoneLabel: 'फ़ोन नंबर (वैकल्पिक, पुष्टि के लिए)',
    photoLabel: 'फ़ोटो जोड़ें (वैकल्पिक)',
    locationLabel: 'मानचित्र पर स्थान चुनें या GPS उपयोग करें',
    useGps: 'मेरा स्थान उपयोग करें',
    submit: 'बचाव रिपोर्ट भेजें',
    submitting: 'भेजा जा रहा है...',
    trackTitle: 'रिपोर्ट स्थिति देखें',
    trackPlaceholder: 'ट्रैकिंग कोड दर्ज करें (जैसे WR-8101)',
    trackBtn: 'स्थिति जांचें',
    submittedTitle: 'रिपोर्ट प्राप्त हुई — ट्रैकिंग कोड सुरक्षित रखें',
    hindiSampleBtn: 'हिंदी डेमो उदाहरण भरें (इंडिया गेट)',
  },
};

const LANDMARKS = [
  { label: 'India Gate', lat: 28.6129, lon: 77.2295 },
  { label: 'Connaught Place', lat: 28.6315, lon: 77.2167 },
  { label: 'Kashmiri Gate', lat: 28.6675, lon: 77.2281 },
  { label: 'AIIMS Gate', lat: 28.5672, lon: 77.2100 },
  { label: 'Anand Vihar', lat: 28.6475, lon: 77.3155 },
];

export function PublicReportPage() {
  const [lang, setLang] = useState<'en' | 'hi'>('hi');
  const t = COPY[lang];

  const [category, setCategory] = useState<Category>('PERSON_COLD');
  const [description, setDescription] = useState('');
  const [exposureHours, setExposureHours] = useState(3);
  const [phone, setPhone] = useState('');
  const [lat, setLat] = useState(28.613);
  const [lon, setLon] = useState(77.2296);
  const [locationLabel, setLocationLabel] = useState('India Gate, New Delhi');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdReport, setCreatedReport] = useState<RescueRecord | null>(null);
  const [idemKey, setIdemKey] = useState(() => `web-${crypto.randomUUID()}`);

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
      setError('Geolocation is not available in this browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)));
        setLon(Number(pos.coords.longitude.toFixed(5)));
        setLocationLabel('GPS Current Location');
      },
      () => {
        setError('Could not read GPS location — tap the map or select a landmark.');
      }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setDescription('');
      setPhotoFile(null);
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

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
        <div>
          <h1 className="text-xl font-bold text-white">{t.title}</h1>
          <p className="text-xs text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>
        <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              lang === 'en' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setLang('hi')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              lang === 'hi' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {createdReport && (
        <div className="bg-emerald-950/60 border border-emerald-500/60 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-5 h-5" />
              <span>{t.submittedTitle}</span>
            </div>
            <PriorityBadge band={createdReport.priorityBand} score={createdReport.priorityScore} />
          </div>
          <div className="text-2xl font-mono font-bold tracking-wider text-white">
            {createdReport.trackingCode}
          </div>
          <p className="text-xs text-slate-300">
            Translated: <span className="text-white">{createdReport.translatedText}</span>{' '}
            <span className="text-slate-400">({createdReport.translationSource})</span>
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-5">
        <div>
          <label className="block text-sm font-semibold text-slate-200 mb-2">{t.category}</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                className={`min-h-[48px] px-4 py-3 rounded-xl border text-sm font-semibold transition ${
                  category === val
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="text-sm font-semibold text-slate-200" htmlFor="report-desc">
              {t.descLabel}
            </label>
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
              }}
              className="text-xs text-cyan-400 hover:text-cyan-300 underline"
            >
              {t.hindiSampleBtn}
            </button>
          </div>
          <textarea
            id="report-desc"
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.descPlaceholder}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-200 mb-1.5" htmlFor="exposure-hrs">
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

          <div>
            <label className="block text-sm font-semibold text-slate-200 mb-1.5" htmlFor="reporter-phone">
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
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 text-sm text-white"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-200 mb-1.5" htmlFor="photo-input">
            {t.photoLabel}
          </label>
          <label className="flex items-center gap-3 min-h-[48px] px-4 py-2 rounded-xl bg-slate-950 border border-dashed border-slate-700 cursor-pointer hover:border-cyan-500">
            <Camera className="w-5 h-5 text-cyan-400" />
            <span className="text-sm text-slate-300">
              {photoFile ? photoFile.name : 'Tap to attach photo (S3 private upload)'}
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

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-200 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-cyan-400" />
              {t.locationLabel}
            </span>
            <button
              type="button"
              onClick={handleUseLocation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300"
            >
              <Navigation className="w-3.5 h-3.5" />
              {t.useGps}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LANDMARKS.map((lm) => (
              <button
                key={lm.label}
                type="button"
                onClick={() => {
                  setLat(lm.lat);
                  setLon(lm.lon);
                  setLocationLabel(lm.label);
                }}
                className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:border-cyan-500"
              >
                {lm.label}
              </button>
            ))}
          </div>

          <LiveMap
            items={publicMap.mapItems}
            shelters={publicMap.shelters}
            weather={publicMap.weather}
            heightClass="h-[240px]"
            selectedPin={{ lat, lon }}
            onSelectPin={(newLat, newLon) => {
              setLat(newLat);
              setLon(newLon);
              setLocationLabel(`${newLat.toFixed(4)}, ${newLon.toFixed(4)}`);
            }}
          />
          <div className="text-xs text-slate-400">
            Selected pin: <span className="text-slate-200">{locationLabel}</span> ({lat}, {lon}) • Public map positions are coarsened for privacy
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-950/70 border border-red-500/60 px-3.5 py-2.5 text-sm text-red-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[52px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition"
        >
          <Send className="w-5 h-5" />
          {submitting ? t.submitting : t.submit}
        </button>
      </form>

      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
          <Search className="w-4 h-4 text-cyan-400" />
          {t.trackTitle}
        </h2>
        <form onSubmit={handleTrack} className="flex gap-2">
          <input
            value={trackCodeInput}
            onChange={(e) => setTrackCodeInput(e.target.value)}
            placeholder={t.trackPlaceholder}
            className="flex-1 min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 text-sm text-white"
          />
          <button
            type="submit"
            className="px-4 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white"
          >
            {t.trackBtn}
          </button>
        </form>
        {trackError && <p className="text-xs text-red-400">{trackError}</p>}
        {tracked && (
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-white">{String(tracked.trackingCode)}</span>
              <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 font-semibold">
                {String(tracked.status)}
              </span>
            </div>
            <p className="text-slate-300">{String(tracked.translatedText || '')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
