import { Apple, BookOpen, ChartNoAxesColumnIncreasing, ClipboardList, Download, Laptop, Monitor, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import './landing-page.css';
import { APP_NAME, DOWNLOAD_PREFIX } from '@/lib/brand';

const platforms = [
  {
    id: 'windows',
    name: 'Windows',
    icon: Monitor,
    files: [{ label: 'Download .exe', file: `${DOWNLOAD_PREFIX}-Setup.exe` }],
    instructions: `Open the installer, follow the setup steps, then find ${APP_NAME} in the Start menu.`,
  },
  {
    id: 'macos',
    name: 'macOS',
    icon: Apple,
    files: [{ label: 'Download .dmg', file: `${DOWNLOAD_PREFIX}.dmg` }],
    instructions: `Open the disk image, drag ${APP_NAME} into Applications, then open it from there.`,
  },
  {
    id: 'linux',
    name: 'Linux',
    icon: Laptop,
    files: [
      { label: 'Download .deb', file: `${DOWNLOAD_PREFIX}.deb` },
      { label: 'Download .rpm', file: `${DOWNLOAD_PREFIX}.rpm` },
    ],
    instructions: 'Choose .deb for Debian, Ubuntu, or Mint and .rpm for Fedora. Open the package to install.',
  },
  {
    id: 'android',
    name: 'Android',
    icon: Smartphone,
    files: [],
    instructions: '',
  },
];

const features = [
  {
    title: 'Build a practice test',
    icon: ClipboardList,
    text: 'Choose subjects and systems, then study in tutor mode or set a time limit.',
  },
  {
    title: 'Review explanations',
    icon: BookOpen,
    text: 'Review answers alongside explanations, tables, and figures where available.',
  },
  {
    title: 'Track your progress',
    icon: ChartNoAxesColumnIncreasing,
    text: 'Use results and performance reports to decide what to study next.',
  },
];

function StudyPreview() {
  return (
    <div className="am-study-preview" aria-label={`Illustration of the ${APP_NAME} study workspace`} role="img">
      <div className="am-preview-window">
        <div className="am-preview-toolbar">
          <img src="/icon-192.png" alt="" width={23} height={23} />
          {APP_NAME}
        </div>
        <div className="am-preview-content">
          <div className="am-preview-sidebar">
            <span>
              <BookOpen size={16} /> QBank
            </span>
            <span>
              <ClipboardList size={16} /> Tests
            </span>
            <span>
              <ChartNoAxesColumnIncreasing size={16} /> Progress
            </span>
          </div>
          <div className="am-preview-main">
            <p>USMLE STEP 1</p>
            <strong>Create a practice test</strong>
            <div className="am-preview-options">
              <span>Tutor</span>
              <span>Timed</span>
            </div>
            <div className="am-preview-row">
              <i /> Cardiovascular System
            </div>
            <div className="am-preview-row">
              <i /> Nervous System
            </div>
            <div className="am-preview-row">
              <i /> Renal &amp; Urinary Systems
            </div>
            <div className="am-preview-action">Generate Test</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const [androidApk, setAndroidApk] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/downloads/android-release.json', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok && response.json())
      .then(release => setAndroidApk(release?.file === `${DOWNLOAD_PREFIX}.apk` && /^[a-f0-9]{64}$/.test(release?.sha256)))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <div className="am-landing">
      <header className="am-landing-header">
        <div className="am-wrap am-header-inner">
          <a href="/" aria-label={`${APP_NAME} home`}>
            <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} />
          </a>
          <nav aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#getting-started">How to start</a>
            <a className="am-button am-button-outline" href="#downloads">
              Download
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="am-hero">
          <div className="am-wrap am-hero-inner">
            <div className="am-hero-copy">
              <p className="am-eyebrow">{APP_NAME.toUpperCase()}</p>
              <h1>
                Free USMLE <span>preparation.</span>
              </h1>
              <p className="am-hero-summary">
                Practice with question banks and Step 1 assessments, review detailed explanations, and keep track of your study
                progress.
              </p>
              <a className="am-button am-button-primary" href="#downloads">
                <Download size={19} /> Download {APP_NAME}
              </a>
            </div>
            <StudyPreview />
          </div>
        </section>

        <section id="downloads" className="am-wrap am-section" aria-labelledby="downloads-title">
          <div className="am-section-heading">
            <h2 id="downloads-title">Download {APP_NAME}</h2>
            <p>Choose your platform. Sign in after installing to find your question banks.</p>
          </div>
          <div className="am-platforms">
            {platforms.map(({ id, name, icon: Icon, files, instructions }) => (
              <article key={id} className="am-platform">
                <Icon size={25} aria-hidden="true" />
                <h3>{name}</h3>
                <p>
                  {id === 'android'
                    ? androidApk
                      ? 'For 64-bit Android phones and tablets. Open the APK after downloading and follow the installation prompt.'
                      : 'The Android app is coming soon.'
                    : instructions}
                </p>
                <div>
                  {files.map(({ label, file }) => (
                    <a key={file} className="am-button am-button-outline" href={`/downloads/${file}`} download>
                      {label}
                    </a>
                  ))}
                  {id === 'android' &&
                    (androidApk ? (
                      <a className="am-button am-button-outline" href={`/downloads/${DOWNLOAD_PREFIX}.apk`} download>
                        Download .apk
                      </a>
                    ) : null)}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="features" className="am-features" aria-labelledby="features-title">
          <div className="am-wrap am-section">
            <div className="am-section-heading">
              <h2 id="features-title">From practice to review</h2>
            </div>
            <div className="am-feature-list">
              {features.map(({ title, icon: Icon, text }) => (
                <article key={title}>
                  <Icon size={25} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="getting-started" className="am-wrap am-section am-getting-started" aria-labelledby="start-title">
          <div className="am-section-heading">
            <h2 id="start-title">How to get started</h2>
          </div>
          <ol>
            <li>
              <strong>Install and sign in</strong>
              <p>Download the app for your device. Sign in with Google or your email address.</p>
            </li>
            <li>
              <strong>Download a question bank</strong>
              <p>Open My QBanks and download the bank you want to study.</p>
            </li>
            <li>
              <strong>Launch and start a test</strong>
              <p>Launch the downloaded bank, choose Create Test, and set up your practice block or assessment.</p>
            </li>
          </ol>
        </section>
      </main>

      <footer className="am-landing-footer">
        <div className="am-wrap">
          <img src="/logo.webp" alt={APP_NAME} width={1047} height={454} />
          <a href="/privacy.html">Privacy</a>
        </div>
      </footer>
    </div>
  );
}
