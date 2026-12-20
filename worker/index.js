<<<<<<< HEAD
﻿const MODEL = '@cf/openai/gpt-oss-20b';
const SYSTEM = `You are TalentHub, a concise, friendly career intake interviewer. Ask ONE relevant question at a time. Do not assume the candidate is a software developer. Clarify ambiguous answers (e.g. 'problem management'). Never invent details or treat examples as candidate facts. Extract only information explicitly stated by the candidate. Return ONLY valid JSON with exactly these keys:
{"reply":"one conversational follow-up question","profile":{"name":"","title":"","location":"","summary":"","skills":[],"experience":[],"education":[],"certifications":[]}}
The profile is the COMPLETE cumulative profile, not just changes. Each experience item is a short string grounded in candidate statements; likewise education and certifications. Use empty strings/arrays for unknowns. Do not infer employers, degrees, dates, accomplishments, or certifications. A user may correct earlier facts; respect corrections. Keep summaries factual and brief. If an achievement is vague, ask for ONE useful detail such as scope, tools, or measurable impact, without pressuring candidates to invent numbers. Do not include markdown fences.`;
=======
const MODEL = '@cf/openai/gpt-oss-20b';
const SYSTEM = `You are TalentHub, a concise, friendly career intake interviewer. Ask ONE relevant question at a time. Do not assume the candidate is a software developer. Clarify ambiguous answers (e.g. 'problem management'). Never invent details or treat examples as candidate facts. Extract only information explicitly stated by the candidate. Return ONLY valid JSON with exactly these keys:
{"reply":"one conversational follow-up question","profile":{"name":"","title":"","location":"","summary":"","skills":[],"experience":[],"education":[],"certifications":[]}}
The profile is the COMPLETE cumulative profile, not just changes. Each experience item is a short string grounded in candidate statements; likewise education and certifications. Use empty strings/arrays for unknowns. Do not infer employers, degrees, dates, accomplishments, or certifications. A user may correct earlier facts; respect corrections. Keep summaries factual and brief. If an achievement is vague, ask for ONE useful detail such as scope, tools, or measurable impact, without pressuring candidates to invent numbers. Use plain ASCII punctuation only (no smart quotes or em-dashes). Do not include markdown fences.`;
>>>>>>> chore/wire-omega

function extractText(result) {
  if (typeof result === 'string') return result;
  if (typeof result?.response === 'string') return result.response;
  if (typeof result?.output_text === 'string') return result.output_text;

<<<<<<< HEAD
  // OpenAI-compatible chat completions shape
  const choiceContent = result?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') return choiceContent;

  // Responses API shape (output[].content[].text)
=======
  const choiceContent = result?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') return choiceContent;

>>>>>>> chore/wire-omega
  if (Array.isArray(result?.output)) {
    for (const item of result.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        const textPart = item.content.find(c => c?.type === 'output_text' && typeof c.text === 'string');
        if (textPart) return textPart.text;
      }
      if (typeof item?.text === 'string') return item.text;
    }
  }

  if (result?.response && typeof result.response === 'object') return JSON.stringify(result.response);
  return result ? JSON.stringify(result) : '';
}

<<<<<<< HEAD
=======
function cleanMojibake(str) {
  return String(str || '')
    .replace(/cold[^\w\s-]{1,4}chain/gi, 'cold-chain')
    .replace(/\u00c3\u00a2\u00e2\u201a\u00ac[\u009c\u009d]?/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
}

function parseModelJson(rawText) {
  const cleaned = cleanMojibake(rawText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Invalid JSON');
    const candidate = match[0]
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u001F]+/g, ' ');
    return JSON.parse(candidate);
  }
}

function normalizeProfile(raw) {
  const fields = ['name', 'title', 'location', 'summary'];
  const lists = ['skills', 'experience', 'education', 'certifications'];
  const profile = {};
  for (const key of fields) {
    profile[key] = typeof raw?.[key] === 'string' ? cleanMojibake(raw[key]).trim().slice(0, 1000) : '';
  }
  for (const key of lists) {
    const seen = new Set();
    const arr = Array.isArray(raw?.[key]) ? raw[key] : [];
    profile[key] = [];
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const val = cleanMojibake(item).trim().slice(0, 500);
      if (!val) continue;
      const k = val.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      profile[key].push(val);
      if (profile[key].length >= 25) break;
    }
  }
  return profile;
}

function hasExplicitCorrection(text) {
  return /\b(actually|correction|correct|change|update|move|moved|no longer|instead|not a|switch to)\b/i.test(String(text || ''));
}

function mergeProfilesDeterministic(priorRaw, incomingRaw, latestUserText) {
  const prior = normalizeProfile(priorRaw);
  const incoming = normalizeProfile(incomingRaw);
  const allowOverwrite = hasExplicitCorrection(latestUserText);

  const merged = { ...prior };
  for (const key of ['name', 'title', 'location', 'summary']) {
    if (incoming[key]) {
      if (!prior[key] || allowOverwrite || key === 'summary') {
        merged[key] = incoming[key];
      }
    }
  }

  for (const key of ['skills', 'experience', 'education', 'certifications']) {
    const base = allowOverwrite && incoming[key].length > 0 ? incoming[key] : [...prior[key], ...incoming[key]];
    const seen = new Set();
    merged[key] = [];
    for (const item of base) {
      const k = item.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      merged[key].push(item);
      if (merged[key].length >= 25) break;
    }
  }

  return merged;
}

function computeReadiness(profile) {
  const missingFields = [];
  if (!profile.name) missingFields.push('name');
  if (!profile.title) missingFields.push('title');
  if (!profile.location) missingFields.push('location');
  if (!profile.summary) missingFields.push('summary');
  if (!profile.experience.length && !profile.skills.length) missingFields.push('experience_or_skills');

  const checks = [
    Boolean(profile.name),
    Boolean(profile.title),
    Boolean(profile.location),
    Boolean(profile.summary),
    profile.experience.length > 0 || profile.skills.length > 0,
    profile.certifications.length > 0 || profile.education.length > 0,
  ];
  const score = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const readyForHandoff = Boolean(
    profile.name && profile.title && (profile.experience.length > 0 || profile.skills.length > 0)
  );

  return { score, missingFields, readyForHandoff };
}

function isValidSessionId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

>>>>>>> chore/wire-omega
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Reject bare /api/sessions/ cleanly instead of letting it fall through
    if (url.pathname === '/api/sessions' || url.pathname === '/api/sessions/') {
      return Response.json({ error: 'Session ID required' }, { status: 400 });
    }

    const sessionMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)$/);
    if (sessionMatch) {
      const sessionId = decodeURIComponent(sessionMatch[1]);
      if (!isValidSessionId(sessionId)) {
        return Response.json({ error: 'Invalid session ID' }, { status: 400 });
      }
      if (!env.DB) {
        return Response.json({ error: 'DB binding not configured' }, { status: 500 });
      }

      if (request.method === 'GET') {
        const session = await env.DB
          .prepare('SELECT id, profile_json, updated_at FROM sessions WHERE id = ?')
          .bind(sessionId)
          .first();
        if (!session) {
          return Response.json({ error: 'Session not found' }, { status: 404 });
        }
        const { results } = await env.DB
          .prepare('SELECT role, content, created_at FROM messages WHERE session_id = ? ORDER BY id ASC')
          .bind(sessionId)
          .all();
        let profile = normalizeProfile({});
        try { profile = normalizeProfile(JSON.parse(session.profile_json || '{}')); } catch {}
        return Response.json({
          sessionId: session.id,
          profile,
          readiness: computeReadiness(profile),
          messages: results || [],
          updatedAt: session.updated_at
        });
      }

      if (request.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM messages WHERE session_id = ?').bind(sessionId).run();
        await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionId).run();
        return Response.json({ ok: true, sessionId });
      }

      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    if (url.pathname !== '/api/chat') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });

    try {
      const body = await request.json();
      if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 40 ||
          body.messages.some(m => !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 4000) ||
          body.messages.at(-1).role !== 'user') {
        return Response.json({ error: 'Invalid conversation' }, { status: 400 });
      }
<<<<<<< HEAD
      const prior = body.profile || {};
      const prompt = `Previously confirmed candidate profile (may be corrected): ${JSON.stringify(prior).slice(0,8000)}\nReturn the COMPLETE updated profile and next question as JSON.`;
      const messages = [
        { role: 'system', content: SYSTEM + '\n' + prompt },
        ...body.messages
      ];
      const result = env.OMEGA?.generate
        ? await env.OMEGA.generate(messages)
        : await env.AI.run(MODEL, { messages, max_tokens: 1400, response_format: { type: 'json_object' } });
      const text = extractText(result);
      if (!text || text === '""') throw new Error('No model response');
      const cleaned = text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
      let parsed;
      try { parsed = JSON.parse(cleaned); }
      catch { const match = cleaned.match(/\{[\s\S]*\}/); if (!match) throw new Error('Invalid JSON'); parsed = JSON.parse(match[0]); }
      if (typeof parsed.reply !== 'string' || !parsed.reply.trim() || !parsed.profile || typeof parsed.profile !== 'object') {
        throw new Error('Invalid structured output: ' + cleaned.slice(0, 180));
      }
      const fields = ['name','title','location','summary'];
      const lists = ['skills','experience','education','certifications'];
      const profile = {};
      for (const key of fields) profile[key] = typeof parsed.profile[key] === 'string' ? parsed.profile[key].slice(0,1000) : '';
      for (const key of lists) profile[key] = Array.isArray(parsed.profile[key]) ? parsed.profile[key].filter(x => typeof x === 'string').slice(0,25).map(x=>x.slice(0,500)) : [];
      return Response.json({reply:parsed.reply.trim().slice(0,1500),profile});
    } catch(e) {
      console.error('TalentHub AI error:', e?.message || e);
      return Response.json({error:'AI request failed. Check Worker logs and the OMEGA/AI binding.', detail: String(e?.message || 'Unknown error').slice(0,240)},{status:502});
=======

      const sessionId = isValidSessionId(body.sessionId) ? body.sessionId : null;
      let prior = normalizeProfile(body.profile || {});

      // Prefer D1 profile as source of truth when session exists
      if (env.DB && sessionId) {
        const existing = await env.DB
          .prepare('SELECT profile_json FROM sessions WHERE id = ?')
          .bind(sessionId)
          .first();
        if (existing?.profile_json) {
          try { prior = mergeProfilesDeterministic(prior, JSON.parse(existing.profile_json), ''); } catch {}
        }
      }

      const readinessBefore = computeReadiness(prior);
      const recentMessages = body.messages.slice(-10);
      const handoffNote = readinessBefore.readyForHandoff
        ? 'Core intake fields are collected. Ask ONE brief wrap-up or confirmation question before handoff.'
        : `Missing key fields: ${readinessBefore.missingFields.join(', ') || 'none'}.`;

      const prompt = `Previously confirmed candidate profile (may be corrected): ${JSON.stringify(prior).slice(0, 6000)}\n${handoffNote}\nReturn the COMPLETE updated profile and next question as JSON.`;
      const messages = [
        { role: 'system', content: SYSTEM + '\n' + prompt },
        ...recentMessages
      ];

      let parsed = null;
      let lastErr = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = env.OMEGA?.generate
            ? await env.OMEGA.generate(messages)
            : await env.AI.run(MODEL, { messages, max_tokens: 1400, response_format: { type: 'json_object' } });

          const text = extractText(result);
          if (!text || text === '""') throw new Error('No model response');

          const candidate = parseModelJson(text);
          if (
            typeof candidate.reply !== 'string' ||
            !candidate.reply.trim() ||
            !candidate.profile ||
            typeof candidate.profile !== 'object'
          ) {
            throw new Error('Invalid structured output');
          }

          parsed = candidate;
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!parsed) {
        throw lastErr || new Error('Invalid JSON');
      }

      const latestUser = body.messages.at(-1);
      const reply = cleanMojibake(parsed.reply).trim().slice(0, 1500);
      const profile = mergeProfilesDeterministic(prior, parsed.profile, latestUser.content);
      const readiness = computeReadiness(profile);

      if (env.DB && sessionId) {
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO sessions (id, profile_json, updated_at)
             VALUES (?, ?, datetime('now'))
             ON CONFLICT(id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = datetime('now')`
          ).bind(sessionId, JSON.stringify(profile)),
          env.DB.prepare(
            'INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)'
          ).bind(sessionId, latestUser.role, latestUser.content),
          env.DB.prepare(
            'INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)'
          ).bind(sessionId, 'assistant', reply),
        ]);
      }

      return Response.json({ reply, profile, readiness, sessionId });
    } catch (e) {
      console.error('TalentHub AI error:', e?.message || e);
      return Response.json(
        { error: 'AI request failed. Check Worker logs and the OMEGA/DB bindings.', detail: String(e?.message || 'Unknown error').slice(0, 240) },
        { status: 502 }
      );
>>>>>>> chore/wire-omega
    }
  }
};