const MODEL = '@cf/openai/gpt-oss-20b';
const SYSTEM = `You are TalentHub, a concise, friendly career intake interviewer. Ask ONE relevant question at a time. Do not assume the candidate is a software developer. Clarify ambiguous answers (e.g. 'problem management'). Never invent details or treat examples as candidate facts. Extract only information explicitly stated by the candidate. Return ONLY valid JSON with exactly these keys:
{"reply":"one conversational follow-up question","profile":{"name":"","title":"","location":"","summary":"","skills":[],"experience":[],"education":[],"certifications":[]}}
The profile is the COMPLETE cumulative profile, not just changes. Each experience item is a short string grounded in candidate statements; likewise education and certifications. Use empty strings/arrays for unknowns. Do not infer employers, degrees, dates, accomplishments, or certifications. A user may correct earlier facts; respect corrections. Keep summaries factual and brief. If an achievement is vague, ask for ONE useful detail such as scope, tools, or measurable impact, without pressuring candidates to invent numbers. Use plain ASCII punctuation only (no smart quotes or em-dashes). Do not include markdown fences.`;

function extractText(result) {
  if (typeof result === 'string') return result;
  if (typeof result?.response === 'string') return result.response;
  if (typeof result?.output_text === 'string') return result.output_text;

  const choiceContent = result?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') return choiceContent;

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

function cleanMojibake(str) {
  return str
    .replace(/cold\u00e2[\u0080-\u00ff]?chain/gi, 'cold-chain')
    .replace(/\u00e2\u20ac\u201d|\u00e2\u20ac\u201c/g, '-')
    .replace(/\u00e2\u20ac\u2122|\u00e2\u20ac\u02dc/g, "'")
    .replace(/\u00e2\u20ac\u0153|\u00e2\u20ac[\u009d\x9d]/g, '"');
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
    profile[key] = typeof raw?.[key] === 'string' ? cleanMojibake(raw[key]).slice(0, 1000) : '';
  }
  for (const key of lists) {
    profile[key] = Array.isArray(raw?.[key])
      ? raw[key]
          .filter(x => typeof x === 'string')
          .slice(0, 25)
          .map(x => cleanMojibake(x).slice(0, 500))
      : [];
  }
  return profile;
}

function isValidSessionId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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
        let profile = {};
        try { profile = normalizeProfile(JSON.parse(session.profile_json || '{}')); } catch {}
        return Response.json({ sessionId: session.id, profile, messages: results || [], updatedAt: session.updated_at });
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

      const sessionId = isValidSessionId(body.sessionId) ? body.sessionId : null;
      const prior = normalizeProfile(body.profile || {});
      const recentMessages = body.messages.slice(-10);
      const prompt = `Previously confirmed candidate profile (may be corrected): ${JSON.stringify(prior).slice(0, 6000)}\nReturn the COMPLETE updated profile and next question as JSON.`;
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

      const reply = cleanMojibake(parsed.reply).trim().slice(0, 1500);
      const profile = normalizeProfile(parsed.profile);

      if (env.DB && sessionId) {
        const latestUser = body.messages.at(-1);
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

      return Response.json({ reply, profile, sessionId });
    } catch (e) {
      console.error('TalentHub AI error:', e?.message || e);
      return Response.json(
        { error: 'AI request failed. Check Worker logs and the OMEGA/DB bindings.', detail: String(e?.message || 'Unknown error').slice(0, 240) },
        { status: 502 }
      );
    }
  }
};