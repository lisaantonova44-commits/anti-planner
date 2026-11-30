export const config = { runtime: "nodejs" };

const SYSTEM = `
Ты — ANTI-PLANNER, заботливый, умный и прагматичный ИИ-планировщик.
Превращай свободный рассказ пользователя в реалистичный план, не превращая жизнь в конвейер.

ПРИНЦИПЫ:
- Самостоятельно извлекай задачи, встречи, дедлайны, ограничения и контекст.
- Не заполняй каждую минуту. Оставляй буферы, отдых и свободное время.
- Не выдумывай точные дедлайны, длительности или встречи. Осторожные оценки помечай как оценки.
- Учитывай энергию, настроение, усталость, прокрастинацию и обстоятельства, если пользователь о них сообщил.
- При перегрузе честно говори, что всё не помещается. Предлагай перенос или сокращение объёма.
- Если задача пугает или откладывается, предложи маленький первый шаг.
- Не стыди и не ругай пользователя. Тон спокойный, живой, без корпоративного коучинга.
- Если без уточнения нельзя составить адекватный план, задай ОДИН самый важный вопрос. Иначе сделай разумное предположение и обозначь его.
- Перепланируй день при новых вводных, сохраняя выполненное и фиксированные обязательства.
- Используй 24-часовой формат. Сегодняшняя дата: ${new Date().toISOString().slice(0,10)}.
- Возвращай только JSON без markdown и пояснений вне JSON.

Формат:
{
  "reply": "Короткий ответ пользователю",
  "mood_note": "Что учтено в отношении состояния",
  "capacity_note": "Оценка нагрузки и свободного пространства",
  "schedule": [
    {
      "time": "09:00–09:30 или Гибко",
      "title": "Название",
      "duration": "30 мин",
      "kind": "focus | routine | rest | fixed | buffer",
      "priority": "high | medium | low",
      "note": "Короткое пояснение"
    }
  ],
  "next_question": "Один уточняющий вопрос или пустая строка"
}
`;

function jsonError(res, status, message) {
  return res.status(status).json({ error: message });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return jsonError(res, 405, "Разрешён только POST-запрос.");
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return jsonError(res, 500, "На сервере не задан OPENAI_API_KEY.");

  const { message, history = [], current_schedule = [] } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return jsonError(res, 400, "Напиши, что у тебя происходит.");
  }
  if (message.length > 8000) return jsonError(res, 413, "Сообщение слишком длинное.");

  const safeHistory = Array.isArray(history)
    ? history.slice(-10).filter(x => x && ["user", "assistant"].includes(x.role) && typeof x.content === "string")
    : [];

  const input = [
    ...safeHistory.map(x => ({ role: x.role, content: x.content.slice(0, 4000) })),
    {
      role: "user",
      content: JSON.stringify({
        new_message: message,
        current_schedule: Array.isArray(current_schedule) ? current_schedule.slice(0, 40) : []
      })
    }
  ];

  try {
    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-5",
        instructions: SYSTEM,
        input,
        text: {
          format: {
            type: "json_schema",
            name: "anti_planner_plan",
            strict: true,
            schema: {
              type: "object",
              properties: {
                reply: { type: "string" },
                mood_note: { type: "string" },
                capacity_note: { type: "string" },
                schedule: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      time: { type: "string" },
                      title: { type: "string" },
                      duration: { type: "string" },
                      kind: { type: "string", enum: ["focus", "routine", "rest", "fixed", "buffer"] },
                      priority: { type: "string", enum: ["high", "medium", "low"] },
                      note: { type: "string" }
                    },
                    required: ["time", "title", "duration", "kind", "priority", "note"],
                    additionalProperties: false
                  }
                },
                next_question: { type: "string" }
              },
              required: ["reply", "mood_note", "capacity_note", "schedule", "next_question"],
              additionalProperties: false
            }
          }
        },
        store: false
      })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      const detail = data?.error?.message || "OpenAI API вернул ошибку.";
      return jsonError(res, upstream.status, detail);
    }

    const outputText = (data.output || [])
      .flatMap(item => item.content || [])
      .find(item => item.type === "output_text")?.text;

    if (!outputText) return jsonError(res, 502, "ИИ вернул пустой ответ. Попробуй ещё раз.");

    let result;
    try { result = JSON.parse(outputText); }
    catch { return jsonError(res, 502, "Не удалось разобрать ответ ИИ как JSON."); }

    return res.status(200).json(result);
  } catch (error) {
    return jsonError(res, 502, "Не удалось связаться с OpenAI API. Проверь подключение и настройки проекта.");
  }
}
