import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Send,
  Sparkles,
  CheckCircle2,
  BriefcaseBusiness,
  GraduationCap,
  Award,
  MapPin,
  RotateCcw
} from 'lucide-react';

import './style.css';

// --------------------------------------------------
// DEFAULT PROFILE
// --------------------------------------------------

const emptyProfile = () => ({
  name: '',
  title: '',
  location: '',
  summary: '',
  skills: [],
  experience: [],
  education: [],
  certifications: []
});

const welcome = [
  {
    who: 'ai',
    text: "Welcome to TalentHub! Let's build your professional profile together. What is your name, and what kind of work do you do?"
  }
];

const storageKey = 'talenthub-prototype-v03';
const sessionIdKey = 'talenthub-session-id-v01';
const sessionIdPattern = /^[a-zA-Z0-9_-]{8,64}$/;

function getOrCreateSessionId() {
  try {
    const existing = localStorage.getItem(sessionIdKey);
    if (existing && sessionIdPattern.test(existing)) return existing;
  } catch {}
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const next = 'sess_' + hex;
  try { localStorage.setItem(sessionIdKey, next); } catch {}
  return next;
}

function rotateSessionId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const next = 'sess_' + hex;
  try { localStorage.setItem(sessionIdKey, next); } catch {}
  return next;
}

// --------------------------------------------------
// SESSION STORAGE
// --------------------------------------------------

function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));

    if (
      saved &&
      Array.isArray(saved.messages) &&
      saved.profile &&
      typeof saved.profile === 'object'
    ) {
      return saved;
    }
  } catch (error) {
    console.warn('Could not restore session:', error);
  }

  return {
    messages: welcome,
    profile: emptyProfile()
  };
}

// --------------------------------------------------
// MAIN APPLICATION
// --------------------------------------------------

function App() {
  const [session, setSession] = useState(loadSession);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const requestVersion = useRef(0);
  const pending = useRef(false);
  const messagesContainerRef = useRef(null);

  // Initialize messages BEFORE using them in effects.
  const { messages, profile } = session;

  const skills = Array.isArray(profile.skills)
    ? profile.skills
    : [];

  const experience = Array.isArray(profile.experience)
    ? profile.experience
    : [];

  const education = Array.isArray(profile.education)
    ? profile.education
    : [];

  const certifications = Array.isArray(profile.certifications)
    ? profile.certifications
    : [];

  // --------------------------------------------------
  // PROFILE COMPLETENESS
  // --------------------------------------------------

  const fields = [
    profile.name,
    profile.title,
    profile.location,
    profile.summary,
    skills.length,
    experience.length,
    education.length,
    certifications.length
  ];

  const completed = fields.filter(Boolean).length;

  const percent = Math.round(
    (completed / fields.length) * 100
  );

  const initials = profile.name
    ? profile.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(name => name[0]?.toUpperCase())
        .join('')
    : '?';

  // --------------------------------------------------
  // SAVE SESSION
  // --------------------------------------------------

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(session)
      );
    } catch (error) {
      console.warn('Unable to save session:', error);
    }
  }, [session]);

  // --------------------------------------------------
  // HYDRATE SESSION FROM D1
  // --------------------------------------------------

  useEffect(() => {
    let active = true;
    const sid = getOrCreateSessionId();

    (async () => {
      try {
        const res = await fetch(`/api/sessions/`);
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.messages) || !data.profile) return;

        const hydratedMessages = data.messages.map((m, i) => ({
          id: m.id || `d1_`,
          who: m.role === 'assistant' ? 'ai' : 'user',
          text: m.content
        }));

        if (hydratedMessages.length > 0) {
          setSession({
            messages: hydratedMessages,
            profile: { ...emptyProfile(), ...data.profile }
          });
        }
      } catch (err) {
        console.warn('D1 hydration skipped:', err);
      }
    })();

    return () => { active = false; };
  }, []);

  // --------------------------------------------------
  // AUTOMATIC CHAT SCROLLING
  // --------------------------------------------------

  useEffect(() => {
    const container = messagesContainerRef.current;

    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [messages, loading]);

  // --------------------------------------------------
  // SEND MESSAGE TO CLOUDFLARE AI
  // --------------------------------------------------

  async function send() {
    const value = draft.trim();

    if (!value || pending.current) return;

    pending.current = true;

    const version = requestVersion.current;

    const updatedMessages = [
      ...messages,
      {
        who: 'user',
        text: value
      }
    ];

    setSession(current => ({
      ...current,
      messages: updatedMessages
    }));

    setDraft('');
    setLoading(true);
    setError('');

    try {
      const conversation = updatedMessages
        .slice(1)
        .filter(message =>
          message.who === 'user' ||
          message.who === 'ai'
        )
        .slice(-40)
        .map(message => ({
          role:
            message.who === 'ai'
              ? 'assistant'
              : 'user',
          content: message.text
        }));

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messages: conversation,
          profile
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          `AI request failed (${response.status}): ${
            data.detail || data.error || 'Unknown error'
          }`
        );
      }

      if (
        typeof data.reply !== 'string' ||
        !data.reply.trim() ||
        !data.profile ||
        typeof data.profile !== 'object'
      ) {
        throw new Error('Invalid AI response');
      }

      if (version !== requestVersion.current) {
        return;
      }

      setSession(current => ({
        messages: [
          ...current.messages,
          {
            who: 'ai',
            text: data.reply.trim()
          }
        ],
        profile: data.profile
      }));

    } catch (err) {
      console.error('TalentHub AI error:', err);

      if (version === requestVersion.current) {
        setError(
          `The AI could not respond: ${err.message}. Your message is saved; you can retry.`
        );
      }

    } finally {
      if (version === requestVersion.current) {
        pending.current = false;
        setLoading(false);
      }
    }
  }

  // --------------------------------------------------
  // RESET CONVERSATION
  // --------------------------------------------------

  function reset() {
    requestVersion.current += 1;
    pending.current = false;

    setSession({
      messages: welcome,
      profile: emptyProfile()
    });

    setDraft('');
    setLoading(false);
    setError('');
  }

  // --------------------------------------------------
  // RETRY FAILED MESSAGE
  // --------------------------------------------------

  function retry() {
    if (pending.current || !error) return;

    const last = messages.at(-1);

    if (last?.who !== 'user') return;

    setSession(current => ({
      ...current,
      messages: current.messages.slice(0, -1)
    }));

    setDraft(last.text);
    setError('Press Send to retry your last message.');
  }

  // --------------------------------------------------
  // REUSABLE PROFILE SECTION
  // --------------------------------------------------

  function renderSection(title, icon, items) {
    return (
      <div className="profileSection">
        <div className="sectionTitle">
          <h3>
            {icon}
            {title}
          </h3>

          <span>
            {String(items.length).padStart(2, '0')}
          </span>
        </div>

        {items.length > 0 ? (
          items.map((item, index) => (
            <p className="note" key={index}>
              {item}
            </p>
          ))
        ) : (
          <p>Not provided yet</p>
        )}
      </div>
    );
  }

  // --------------------------------------------------
  // APPLICATION INTERFACE
  // --------------------------------------------------

  return (
    <div className="app">

      {/* TOP NAVIGATION */}

      <header className="top">

        <div className="brand">
          <div className="mark">
            T<span>✦</span>
          </div>

          <strong>TalentHub</strong>

          <span className="brandTag">
            WORKSPACE
          </span>
        </div>

        <nav>
          <span className="compactLabel">
            Candidate intake
          </span>
        </nav>

        <div className="topRight">

          <span className="saveIndicator">
            <CheckCircle2 size={14} />
            Saved in this browser
          </span>

          <span className="avatar small">
            {initials}
          </span>

          <span className="username">
            {profile.name || 'New candidate'}
          </span>

        </div>

      </header>

      {/* MAIN WORKSPACE */}

      <main className="workspace">

        <div className="grid">

          {/* LEFT PANEL: CONVERSATION */}

          <section className="panel chat">

            <div className="panelHead">

              <div>
                <span className="sectionKicker">
                  01 / CONVERSATION
                </span>

                <h2>Candidate intake</h2>
              </div>

              <button
                className="iconButton"
                onClick={reset}
                title="Start over"
                aria-label="Start over"
              >
                <RotateCcw size={17} />
              </button>

            </div>

            {/* PROGRESS */}

            <div className="progress">

              <div className="progressRow">
                <span>Profile completeness</span>
                <strong>{percent}%</strong>
              </div>

              <div className="track">
                <div
                  style={{
                    width: `${percent}%`
                  }}
                />
              </div>

            </div>

            {/* CANDIDATE STATUS */}

            <div className="person">

              <span className="avatar">
                {initials}
              </span>

              <div>
                <strong>
                  {profile.name || 'New candidate'}
                </strong>

                <small>
                  <span className="online" />
                  Active session
                </small>
              </div>

              <span className="personBadge">
                CANDIDATE
              </span>

            </div>

            {/* SCROLLABLE MESSAGES */}

            <div
              className="messages"
              ref={messagesContainerRef}
              aria-live="polite"
            >

              {messages.map((message, index) => (
                <div
                  className={`message ${message.who}`}
                  key={index}
                >

                  {message.who === 'ai' && (
                    <span className="aiIcon">
                      <Sparkles size={13} />
                    </span>
                  )}

                  <div className="bubble">
                    {message.text}
                  </div>

                </div>
              ))}

              {/* LOADING INDICATOR */}

              {loading && (
                <div className="message ai">

                  <span className="aiIcon">
                    <Sparkles size={13} />
                  </span>

                  <div className="bubble">
                    TalentHub is thinking...
                  </div>

                </div>
              )}

            </div>

            {/* MESSAGE COMPOSER */}

            <div className="composer">

              <div className="hint">
                YOUR RESPONSE
              </div>

              <div className="inputRow">

                <textarea
                  value={draft}
                  onChange={event =>
                    setDraft(event.target.value)
                  }
                  onKeyDown={event => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Share your experience..."
                  rows={2}
                  maxLength={4000}
                  disabled={loading}
                />

                <button
                  onClick={send}
                  disabled={loading || !draft.trim()}
                  aria-label="Send response"
                >
                  <Send size={18} />
                </button>

              </div>

              {/* ERROR MESSAGE */}

              {error && (
                <p
                  role="alert"
                  style={{
                    color: '#b3261e',
                    fontSize: 12
                  }}
                >
                  {error}

                  {messages.at(-1)?.who === 'user' && (
                    <button
                      type="button"
                      onClick={retry}
                    >
                      Retry
                    </button>
                  )}
                </p>
              )}

              <small>
                {loading
                  ? 'Waiting for AI response...'
                  : 'Press Enter to send · Shift + Enter for a new line'}
              </small>

            </div>

          </section>

          {/* RIGHT PANEL: LIVE PROFILE */}

          <section className="panel profile">

            <div className="panelHead">

              <div>
                <span className="sectionKicker">
                  02 / LIVE PREVIEW
                </span>

                <h2>Candidate profile</h2>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10
                }}
              >

                <button
                  className="iconButton no-print"
                  onClick={() => window.print()}
                  title="Print or save profile as PDF"
                >
                  Save as PDF
                </button>

                <span className="live">
                  <span className="pulse" />
                  LIVE
                </span>

              </div>

            </div>

            {/* SCROLLABLE PROFILE */}

            <div className="profileScroll">

              {/* PROFILE HEADER */}

              <div className="hero">

                <div className="bigAvatar">
                  {initials}
                </div>

                <div>

                  <h2>
                    {profile.name || 'Your name'}
                  </h2>

                  <p>
                    {profile.title ||
                      'Professional title not provided'}
                  </p>

                  <div className="social">

                    {profile.location && (
                      <span>
                        <MapPin size={13} />
                        {profile.location}
                      </span>
                    )}

                  </div>

                </div>

              </div>

              {/* PROFESSIONAL SUMMARY */}

              <div className="profileSection">

                <div className="sectionTitle">
                  <h3>Professional summary</h3>

                  <span>
                    {profile.summary ? '01' : '00'}
                  </span>
                </div>

                <p>
                  {profile.summary ||
                    'Your professional summary will appear as you share your experience.'}
                </p>

              </div>

              {/* CORE SKILLS */}

              <div className="profileSection">

                <div className="sectionTitle">
                  <h3>Core skills</h3>

                  <span>
                    {String(skills.length).padStart(2, '0')}
                  </span>
                </div>

                {skills.length > 0 ? (

                  <div className="chips">

                    {skills.map((skill, index) => (
                      <span key={index}>
                        {skill}
                      </span>
                    ))}

                  </div>

                ) : (
                  <p>Not provided yet</p>
                )}

              </div>

              {/* EXPERIENCE */}

              {renderSection(
                'Experience',
                <BriefcaseBusiness size={17} />,
                experience
              )}

              {/* EDUCATION */}

              {renderSection(
                'Education',
                <GraduationCap size={17} />,
                education
              )}

              {/* CERTIFICATIONS */}

              {renderSection(
                'Certifications',
                <Award size={17} />,
                certifications
              )}

            </div>

            {/* PROFILE FOOTER */}

            <div className="profileFoot">

              <span>
                <CheckCircle2 size={15} />
                Based on your answers
              </span>

              <span>PROTOTYPE</span>

            </div>

          </section>

        </div>

      </main>

    </div>
  );
}

createRoot(
  document.getElementById('root')
).render(<App />);