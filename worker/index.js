const MODEL = '@cf/openai/gpt-oss-20b';
const SYSTEM = `You are TalentHub, a concise, friendly career intake interviewer. Ask ONE relevant question at a time. Do not assume the candidate is a software developer. Clarify ambiguous answers (e.g. 'problem management'). Never invent details or treat examples as candidate facts. Extract only information explicitly stated by the candidate. Return ONLY valid JSON with exactly these keys:
{"reply":"one conversational follow-up question","profile":{"name":"","title":"","location":"","summary":"","skills":[],"experience":[],"education":[],"certifications":[]}}
The profile is the COMPLETE cumulative profile, not just changes. Each experience item is a short string grounded in candidate statements; likewise education and certifications. Use empty strings/arrays for unknowns. Do not infer employers, degrees, dates, accomplishments, or certifications. A user may correct earlier facts; respect corrections. Keep summaries factual and brief. If an achievement is vague, ask for ONE useful detail such as scope, tools, or measurable impact, without pressuring candidates to invent numbers. Do not include markdown fences.`;

function extractText(result) {
  if (typeof result === 'string') return result;
  if (typeof result?.response === 'string') return result.response;
  if (typeof result?.output_text === 'string') return result.output_text;

  // OpenAI-compatible chat completions shape
  const choiceContent = result?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') return choiceContent;

  // Responses API shape (output[].content[].text)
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/chat') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return Response.json({error:'Method not allowed'}, {status:405});
    try {
      const body = await request.json();
      if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 40 ||
          body.messages.some(m => !['user','assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 4000) ||
          body.messages.at(-1).role !== 'user') {
        return Response.json({error:'Invalid conversation'}, {status:400});
      }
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
    }
  }
};
