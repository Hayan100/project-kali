import {
  Apple,
  Check,
  ClipboardList,
  Download,
  Highlighter,
  Laptop,
  LibraryBig,
  Monitor,
  RefreshCw,
  Smartphone,
  Timer,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import './landing-page.css';
import { APP_NAME, DOWNLOAD_PREFIX } from '@/lib/brand';

type PlatformId = 'windows' | 'macos' | 'linux' | 'android';

const downloadUrl = (file: string) => `/downloads/${file}?version=${import.meta.env.VITE_APP_VERSION}`;

const code = (text: string) => <code className="am-code">{text}</code>;

const platforms: {
  id: PlatformId;
  name: string;
  icon: typeof Monitor;
  note: string;
  files: { label: string; file: string }[];
  steps: ReactNode[];
  warning?: { title: string; body: ReactNode };
}[] = [
  {
    id: 'windows',
    name: 'Windows',
    icon: Monitor,
    note: 'Windows 10 and 11',
    files: [{ label: 'Download for Windows', file: `${DOWNLOAD_PREFIX}-Setup.exe` }],
    steps: [
      'Download the installer and open it from your Downloads folder.',
      'Follow the setup steps. No administrator password is needed.',
      `Open ${APP_NAME} from the Start menu and sign in.`,
    ],
    warning: {
      title: 'If you see “Windows protected your PC”',
      body: (
        <>
          Click <b>More info</b>, then <b>Run anyway</b>. Windows shows this for new apps that are not yet widely downloaded.
        </>
      ),
    },
  },
  {
    id: 'macos',
    name: 'macOS',
    icon: Apple,
    note: 'Apple silicon and Intel Macs',
    files: [{ label: 'Download for Mac', file: `${DOWNLOAD_PREFIX}.dmg` }],
    steps: [
      `Open the downloaded .dmg and drag ${APP_NAME} into the Applications folder.`,
      `Open ${APP_NAME} from Applications. The first time, macOS stops it and shows a message. Click Done.`,
      <>
        Open <b>System Settings → Privacy &amp; Security</b>, scroll down to Security, click <b>Open Anyway</b> and enter your Mac
        password. The app opens normally from then on.
      </>,
    ],
    warning: {
      title: 'If macOS says the app “is damaged”',
      body: (
        <>
          Open <b>Terminal</b>, paste {code(`xattr -cr "/Applications/${APP_NAME}.app"`)} and press Return, then open the app
          again. This only removes the flag macOS adds to apps downloaded outside the App Store.
        </>
      ),
    },
  },
  {
    id: 'linux',
    name: 'Linux',
    icon: Laptop,
    note: 'Ubuntu, Debian, Mint and Fedora',
    files: [
      { label: 'Download .deb', file: `${DOWNLOAD_PREFIX}.deb` },
      { label: 'Download .rpm', file: `${DOWNLOAD_PREFIX}.rpm` },
    ],
    steps: [
      'Ubuntu, Debian or Mint: download the .deb. Fedora: download the .rpm.',
      'Double-click the file to open it in your Software app, then click Install.',
      <>
        Or install from a terminal in your Downloads folder: {code(`sudo apt install ./${DOWNLOAD_PREFIX}.deb`)} or{' '}
        {code(`sudo dnf install ./${DOWNLOAD_PREFIX}.rpm`)}
      </>,
    ],
  },
  {
    id: 'android',
    name: 'Android',
    icon: Smartphone,
    note: '64-bit phones and tablets',
    files: [{ label: 'Download APK', file: `${DOWNLOAD_PREFIX}.apk` }],
    steps: [
      'Download the APK on your phone, then tap it in your notifications or Downloads.',
      <>
        If asked, tap <b>Settings</b>, turn on <b>Allow from this source</b> for your browser, go back and tap <b>Install</b>.
      </>,
      `Open ${APP_NAME} from your home screen and sign in.`,
    ],
    warning: {
      title: 'If Play Protect warns you',
      body: (
        <>
          Tap <b>More details</b>, then <b>Install anyway</b>. The app comes from this website rather than the Play Store, so
          Android asks you to confirm.
        </>
      ),
    },
  },
];

const shots = [
  { src: '/landing/dashboard.webp', alt: 'Dashboard with score, QBank usage, study plan and subject performance' },
  { src: '/landing/explanation.webp', alt: 'A question with answer choices, peer percentages and a full explanation' },
  { src: '/landing/reports.webp', alt: 'Performance report by subject with usage, correct, incorrect and percentile rank' },
  { src: '/landing/graphs.webp', alt: 'Graph of scores over time' },
];

const exams = [
  { name: 'Step 1', text: 'Mechanisms, pathology and pharmacology in clinical vignettes.' },
  { name: 'Step 2 CK', text: 'Diagnosis, next best step and management for the wards.' },
  { name: 'Step 3', text: 'Long-term management, prognosis, ethics and patient safety.' },
];

const spotlights = [
  {
    shot: '/landing/explanation.webp',
    alt: 'A question with answer choices, peer percentages and a full explanation',
    kicker: 'Questions',
    title: 'Learn from every question',
    text: 'Exam-style vignettes in tutor or timed mode. After each answer you see why every choice is right or wrong.',
    points: ['Explanation for every choice', 'Educational objective', 'How other students answered'],
  },
  {
    shot: '/landing/reports.webp',
    alt: 'Performance report by subject with usage, correct, incorrect and percentile rank',
    kicker: 'Analytics',
    title: 'Know exactly where you stand',
    text: 'Scores, percentile and time for every subject, system and topic, so you spend your hours on your weakest areas.',
    points: ['Reports by subject, system and topic', 'Score graphs over time', 'Study recommendations'],
  },
  {
    shot: '/landing/dashboard.webp',
    alt: 'Dashboard with score, QBank usage, study plan and subject performance',
    kicker: 'Planner',
    title: 'A plan built around your exam date',
    text: 'Set your exam date and get daily targets that adjust when you fall behind.',
    points: ['Daily question targets', 'Self-assessment days', 'Catch-up days'],
  },
];

const features = [
  { icon: Timer, title: 'Exam-day interface', text: 'Blocks of up to 40 questions with lab values and a calculator.' },
  { icon: ClipboardList, title: 'Custom tests', text: 'Build tests from unused, incorrect or marked questions.' },
  { icon: Highlighter, title: 'Highlights and notes', text: 'Highlight in five colours and keep notes on any question.' },
  { icon: Zap, title: 'Flashcards and notebook', text: 'Turn questions into cards and clip explanations into notes.' },
  { icon: LibraryBig, title: 'Medical Library', text: 'Read reference books in the app, right at the page you need.' },
  { icon: RefreshCw, title: 'Synced to your account', text: 'Switch to a new laptop or phone and carry on where you left off.' },
];

const faqs = [
  {
    q: `Is ${APP_NAME} really free?`,
    a: 'Yes. Every QBank, test mode and analytics feature is free. There is no trial and no card is needed.',
  },
  {
    q: 'Why does my device warn me when I install it?',
    a: 'Windows, macOS and Android warn about apps that do not come from their own stores. The steps for your device above show the one or two taps needed to continue.',
  },
  {
    q: 'Can I use it on my laptop and my phone?',
    a: 'Yes, one device at a time. Signing in on a new device signs out the previous one, and your tests, notes and plan carry over.',
  },
];

function detectPlatform(): PlatformId {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/Mac/i.test(ua)) return 'macos';
  if (/Linux/i.test(ua)) return 'linux';
  return 'windows';
}

function MacWindow({ children }: { children: ReactNode }) {
  return (
    <div className="am-mac">
      <div className="am-mac-bar">
        <span className="am-mac-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="am-mac-title">{APP_NAME}</span>
      </div>
      {children}
    </div>
  );
}

function HeroShowcase() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setActive(i => (i + 1) % shots.length), 4500);
    return () => clearInterval(timer);
  }, [paused]);

  return (
    <div className="am-showcase">
      <MacWindow>
        <div className="am-showcase-frame">
          {shots.map((s, i) => (
            <img
              key={s.src}
              src={s.src}
              alt={i === active ? s.alt : ''}
              width={1920}
              height={1200}
              loading={i === 0 ? 'eager' : 'lazy'}
              className={i === active ? 'is-active' : undefined}
            />
          ))}
        </div>
      </MacWindow>
      <div className="am-carousel-dots" role="tablist" aria-label="App screenshots">
        {shots.map((s, i) => (
          <button
            key={s.src}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-label={`Screenshot ${i + 1} of ${shots.length}`}
            className={i === active ? 'is-active' : undefined}
            onClick={() => {
              setActive(i);
              setPaused(true);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function LandingPage() {
  const [mine] = useState(detectPlatform);
  const minePlatform = platforms.find(p => p.id === mine) ?? platforms[0];

  return (
    <div className="am-landing">
      <header className="am-landing-header">
        <div className="am-wrap am-header-inner">
          <a href="/" aria-label={`${APP_NAME} home`}>
            <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} />
          </a>
          <nav aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#faq">FAQ</a>
            <a className="am-button am-button-dark" href="#downloads">
              <Download size={17} /> Download
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="am-hero">
          <div className="am-wrap am-hero-inner">
            <div className="am-hero-copy">
              <p className="am-pill">
                <span>Free</span> USMLE Step 1 · Step 2 CK · Step 3
              </p>
              <h1>
                Prepare for the USMLE, <span>completely free.</span>
              </h1>
              <p className="am-hero-summary">
                Exam-style question banks with full explanations, a study planner and analytics that show you what to study next.
                No trial and no catch.
              </p>
              <div className="am-hero-actions">
                <a className="am-button am-button-primary" href={downloadUrl(minePlatform.files[0].file)} download>
                  <Download size={19} /> Download for {minePlatform.name}
                </a>
                <a className="am-button am-button-ghost" href="#downloads">
                  Other devices
                </a>
              </div>
              <ul className="am-trust">
                <li>Windows, Mac, Linux, Android</li>
                <li>No card, no ads</li>
              </ul>
            </div>
            <HeroShowcase />
          </div>
        </section>

        <section id="features" className="am-wrap am-section" aria-labelledby="features-title">
          <div className="am-section-heading am-center">
            <p className="am-kicker">Features</p>
            <h2 id="features-title">Everything you need to pass</h2>
          </div>
          <div className="am-exams">
            {exams.map(e => (
              <article key={e.name}>
                <span>USMLE</span>
                <h3>{e.name}</h3>
                <p>{e.text}</p>
              </article>
            ))}
          </div>
          <div className="am-spotlights">
            {spotlights.map(f => (
              <article key={f.title}>
                <div className="am-spotlight-copy">
                  <p className="am-kicker">{f.kicker}</p>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                  <ul>
                    {f.points.map(pt => (
                      <li key={pt}>
                        <Check size={16} aria-hidden="true" />
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
                <MacWindow>
                  <img src={f.shot} alt={f.alt} width={1920} height={1200} loading="lazy" />
                </MacWindow>
              </article>
            ))}
          </div>
          <div className="am-more">
            <h3>And everything else you need</h3>
            <div className="am-feature-grid">
              {features.map(({ icon: Icon, title, text }) => (
                <article key={title}>
                  <span>
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <h4>{title}</h4>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="downloads" className="am-downloads" aria-labelledby="downloads-title">
          <div className="am-wrap am-section">
            <div className="am-section-heading am-center">
              <p className="am-kicker">Download</p>
              <h2 id="downloads-title">Install {APP_NAME} in a minute</h2>
              <p>Each device has its own steps, including what to do if it shows a warning.</p>
              <p>
                If Chrome says the file is <b>suspicious</b>: on a computer, press <b>Ctrl+J</b> (⌘+Option+L on Mac) and choose{' '}
                <b>Keep</b> or <b>Download suspicious file</b>; on a phone, tap <b>Download anyway</b>. Chrome warns about any new
                app that isn't from an app store; the file is our own app.
              </p>
            </div>
            <div className="am-platforms">
              {platforms.map(({ id, name, icon: Icon, note, files, steps, warning }) => (
                <article key={id} className={`am-platform${id === mine ? ' is-mine' : ''}`}>
                  <header>
                    <span className="am-platform-icon">
                      <Icon size={24} aria-hidden="true" />
                    </span>
                    <div>
                      <h3>
                        {name}
                        {id === mine && <em>Your device</em>}
                      </h3>
                      <p>{note}</p>
                    </div>
                  </header>
                  <div className="am-platform-files">
                    {files.map(({ label, file }, i) => (
                      <a
                        key={file}
                        className={`am-button ${i === 0 ? 'am-button-primary' : 'am-button-outline'}`}
                        href={downloadUrl(file)}
                        download
                      >
                        <Download size={17} /> {label}
                      </a>
                    ))}
                  </div>
                  <ol className="am-steps">
                    {steps.map((step, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list that never reorders
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                  {warning && (
                    <div className="am-warning">
                      <TriangleAlert size={18} aria-hidden="true" />
                      <div>
                        <strong>{warning.title}</strong>
                        <p>{warning.body}</p>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="am-wrap am-section am-faq" aria-labelledby="faq-title">
          <div className="am-section-heading am-center">
            <p className="am-kicker">FAQ</p>
            <h2 id="faq-title">Questions, answered</h2>
          </div>
          <div>
            {faqs.map(f => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="am-landing-footer">
        <div className="am-wrap">
          <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} />
          <p>
            © {new Date().getFullYear()} {APP_NAME}. Not affiliated with the USMLE, NBME or FSMB.
          </p>
          <a href="/privacy">Privacy</a>
        </div>
      </footer>
    </div>
  );
}
