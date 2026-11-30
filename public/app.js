const $ = (s) => document.querySelector(s);
const input = $("#messageInput");
const sendBtn = $("#sendBtn");
const chatLog = $("#chatLog");
const planContent = $("#planContent");
const statusLabel = $("#planStatus");
const connection = $("#connection");
let history = [];
let currentSchedule = [];
let busy = false;

const today = new Date();
$("#todayLabel").textContent = today.toLocaleDateString("ru-RU", {day:"2-digit", month:"long", year:"numeric"}).toUpperCase();

function escapeHTML(value="") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 3600);
}
function addMessage(role, text) {
  const wrapper = document.createElement("div");
  wrapper.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;
  const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = role === "user" ? "я" : "a.";
  const bubble = document.createElement("div"); bubble.className = "bubble";
  const p = document.createElement("p"); p.textContent = text; bubble.appendChild(p);
  if (role === "assistant") {
    const stamp = document.createElement("span"); stamp.className = "message-time"; stamp.textContent = "АНТИ-ПЛАНЕР / СЕЙЧАС"; bubble.appendChild(stamp);
  }
  wrapper.append(avatar, bubble); chatLog.appendChild(wrapper); chatLog.scrollTop = chatLog.scrollHeight;
}
function renderPlan(data) {
  currentSchedule = data.schedule || [];
  statusLabel.textContent = currentSchedule.length ? "ПЛАН ОБНОВЛЁН" : "НЕТ БЛОКОВ";
  const notes = [data.mood_note, data.capacity_note].filter(Boolean);
  let html = notes.map((n,i) => `<div class="summary-note"><strong>${i===0?"СОСТОЯНИЕ":"НАГРУЗКА"}</strong><br>${escapeHTML(n)}</div>`).join("");
  if (currentSchedule.length) {
    html += `<div class="schedule-list">${currentSchedule.map(item => `
      <div class="schedule-item">
        <div class="schedule-time">${escapeHTML(item.time)}<br><span style="font-size:8px;color:#aaa">${escapeHTML(item.duration)}</span></div>
        <div>
          <div class="schedule-title"><span class="kind-dot kind-${escapeHTML(item.kind)}"></span>${escapeHTML(item.title)}</div>
          <div class="schedule-meta">${escapeHTML(({high:"ВАЖНО",medium:"СРЕДНИЙ ПРИОРИТЕТ",low:"БЕЗ СПЕШКИ"})[item.priority] || item.priority)}</div>
          ${item.note ? `<div class="schedule-note">${escapeHTML(item.note)}</div>` : ""}
        </div>
      </div>`).join("")}</div>`;
  } else {
    html += `<div class="empty-plan" style="min-height:180px"><h3>Пока без расписания.</h3><p>Можно продолжить рассказывать — я не буду придумывать дела за тебя.</p></div>`;
  }
  if (data.next_question) html += `<div class="next-question"><span>ОДИН ВОПРОС, ЧТОБЫ УТОЧНИТЬ ПЛАН</span>${escapeHTML(data.next_question)}</div>`;
  planContent.innerHTML = html;
}
async function sendMessage() {
  const message = input.value.trim();
  if (!message || busy) return;
  busy = true; sendBtn.disabled = true; sendBtn.querySelector("span").textContent = "ДУМАЮ…";
  addMessage("user", message);
  const oldHistory = [...history];
  history.push({role:"user", content:message});
  input.value = "";
  const typing = document.createElement("div"); typing.className = "typing"; typing.textContent = "АНТИ-ПЛАНЕР СОБИРАЕТ МЫСЛИ…";
  chatLog.appendChild(typing); chatLog.scrollTop = chatLog.scrollHeight;
  try {
    const response = await fetch("/api/plan", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message, history:oldHistory, current_schedule:currentSchedule})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Что-то пошло не так.");
    typing.remove();
    addMessage("assistant", data.reply || "Я обновил план.");
    history.push({role:"assistant", content:data.reply || ""});
    renderPlan(data);
  } catch (err) {
    typing.remove();
    addMessage("assistant", "Не получилось связаться с ИИ. " + err.message);
    toast(err.message);
    history = oldHistory;
  } finally {
    busy = false; sendBtn.disabled = false; sendBtn.querySelector("span").textContent = "РАЗОБРАТЬСЯ"; input.focus();
  }
}
sendBtn.addEventListener("click", sendMessage);
input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
$("#resetBtn").addEventListener("click", () => {
  if (!confirm("Начать разговор заново? Текущая переписка и план будут очищены.")) return;
  history = []; currentSchedule = [];
  chatLog.innerHTML = `<div class="message assistant-message"><div class="avatar">a.</div><div class="bubble"><p>Начнём с чистого листа. Расскажи, что у тебя происходит — можно без структуры и красивых формулировок.</p><span class="message-time">АНТИ-ПЛАНЕР / СЕЙЧАС</span></div></div>`;
  planContent.innerHTML = `<div class="empty-plan"><div class="empty-orbit"><span>✳</span></div><h3>Здесь будет<br><em>чуть больше ясности.</em></h3><p>Сначала расскажи, что у тебя происходит. Я не стану занимать каждую свободную минуту.</p><div class="empty-foot">ПЛАН ПОЯВИТСЯ ПОСЛЕ ПЕРВОГО СООБЩЕНИЯ</div></div>`;
  statusLabel.textContent = "ПОКА ПУСТО";
});
fetch("/api/status").then(r=>r.json()).then(data=>{
  connection.textContent = data.configured ? "ИИ НА СВЯЗИ" : "ГОТОВ К НАСТРОЙКЕ";
}).catch(()=>{connection.textContent="СЕРВЕР НЕ ОТВЕЧАЕТ";});
