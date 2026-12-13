import os, json, hmac, hashlib, sqlite3, asyncio, time
from contextlib import asynccontextmanager
import httpx
from fastapi import FastAPI, Request, HTTPException, Depends, Header, BackgroundTasks
from fastapi.responses import FileResponse, PlainTextResponse

E = os.environ.get
APP_TOKEN = E("APP_TOKEN")
if not APP_TOKEN:
    raise SystemExit("Hãy đặt APP_TOKEN trong file .env")
PAGES = json.loads(E("FB_PAGES") or "{}")
TG = f"https://api.telegram.org/bot{E('TG_BOT_TOKEN', '')}"
AI_URL = E("AI_BASE_URL") or "https://api.openai.com/v1"

db = sqlite3.connect("chat.db", check_same_thread=False)
db.executescript("""
create table if not exists conv(id text primary key, name text, auto int default 0);
create table if not exists msg(id integer primary key, conv text, me int, text text, ts real, mid text unique);
create table if not exists kb(id integer primary key, text text);
create table if not exists cfg(k text primary key, v text);
""")
http = httpx.AsyncClient(timeout=60)

def q(sql, *args):
    with db:
        return db.execute(sql, args).fetchall()

def cfg(k, default=""):
    r = q("select v from cfg where k=?", k)
    return r[0][0] if r else default

def save(conv, name, me, text, mid=None):
    q("insert or ignore into conv(id,name) values(?,?)", conv, name)
    with db:
        return db.execute("insert or ignore into msg(conv,me,text,ts,mid) values(?,?,?,?,?)",
                          (conv, me, text, time.time(), mid)).rowcount > 0

async def send(conv, text):
    kind, rest = conv.split(":", 1)
    if kind == "tg":
        r = await http.post(f"{TG}/sendMessage", json={"chat_id": rest, "text": text})
        data = r.json()
        if not data.get("ok"):
            raise HTTPException(502, data.get("description", "Telegram lỗi"))
        mid = f"tg:{rest}:{data['result']['message_id']}"
    else:
        page, psid = rest.split(":")
        r = await http.post("https://graph.facebook.com/me/messages",
                            params={"access_token": PAGES[page]},
                            json={"recipient": {"id": psid}, "messaging_type": "RESPONSE",
                                  "message": {"text": text}})
        data = r.json()
        if "error" in data:
            raise HTTPException(502, data["error"].get("message", "Facebook lỗi"))
        mid = data.get("message_id")
    save(conv, "", 1, text, mid)

def ai_headers():
    return {"Authorization": f"Bearer {cfg('key', E('AI_API_KEY', ''))}"}

async def draft(conv):
    model = cfg("model")
    if not model:
        raise HTTPException(400, "Chưa chọn model trong Cài đặt")
    kb = "\n".join(t for (t,) in q("select text from kb"))[:8000]
    hist = q("select me,text from msg where conv=? order by id desc limit 20", conv)
    system = (cfg("prompt", "Trả lời lịch sự, ngắn gọn.") +
              "\nChỉ dựa vào kiến thức sau, không chắc thì nói sẽ hỏi lại.\n" + kb)
    messages = [{"role": "system", "content": system}] + [
        {"role": "assistant" if me else "user", "content": t} for me, t in reversed(hist)]
    r = await http.post(f"{AI_URL}/chat/completions", headers=ai_headers(),
                        json={"model": model, "messages": messages})
    if r.is_error:
        raise HTTPException(502, f"AI lỗi {r.status_code}")
    return r.json()["choices"][0]["message"]["content"]

async def auto_reply(conv):
    if q("select auto from conv where id=?", conv)[0][0]:
        try:
            await send(conv, await draft(conv))
        except Exception as e:
            print("Tự trả lời lỗi:", type(e).__name__)

async def poll_telegram():
    offset, tasks = 0, set()
    while True:
        try:
            r = await http.get(f"{TG}/getUpdates", params={"offset": offset, "timeout": 30})
            for u in r.json()["result"]:
                offset = u["update_id"] + 1
                m = u.get("message", {})
                if not m.get("text"):
                    continue
                c = m["chat"]
                conv = f"tg:{c['id']}"
                if save(conv, c.get("title") or c.get("first_name", "Telegram"), 0,
                        m["text"], f"{conv}:{m['message_id']}"):
                    t = asyncio.create_task(auto_reply(conv))
                    tasks.add(t)
                    t.add_done_callback(tasks.discard)
        except Exception as e:
            print("Telegram lỗi:", type(e).__name__)
            await asyncio.sleep(5)

@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(poll_telegram()) if E("TG_BOT_TOKEN") else None
    yield
    if task:
        task.cancel()

app = FastAPI(lifespan=lifespan)

@app.get("/")
async def home():
    return FileResponse(os.path.join(os.path.dirname(__file__), "index.html"))

@app.get("/webhook")
async def verify(req: Request):
    p, token = req.query_params, E("FB_VERIFY_TOKEN")
    if token and p.get("hub.verify_token") == token:
        return PlainTextResponse(p.get("hub.challenge", ""))
    raise HTTPException(403)

@app.post("/webhook")
async def webhook(req: Request, bg: BackgroundTasks):
    body, secret = await req.body(), E("FB_APP_SECRET", "")
    sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    if not secret or not hmac.compare_digest(sig.encode(), req.headers.get("x-hub-signature-256", "").encode()):
        raise HTTPException(403)
    for entry in json.loads(body).get("entry", []):
        page = entry["id"]
        for ev in entry.get("messaging", []):
            m = ev.get("message", {})
            if page not in PAGES or not m.get("text"):
                continue
            echo = m.get("is_echo", False)
            psid = ev["recipient" if echo else "sender"]["id"]
            conv = f"fb:{page}:{psid}"
            if save(conv, f"Khách {psid[-4:]}", int(echo), m["text"], m.get("mid")) and not echo:
                bg.add_task(auto_reply, conv)
    return "ok"

def auth(x_token: str = Header("")):
    if not hmac.compare_digest(x_token.encode(), APP_TOKEN.encode()):
        raise HTTPException(401, "Sai mật khẩu")

guard = [Depends(auth)]

@app.get("/api/convs", dependencies=guard)
async def convs():
    rows = q("""select c.id,c.name,c.auto,m.text from conv c join msg m
                on m.id=(select max(id) from msg where conv=c.id) order by m.id desc""")
    return [dict(zip(("id", "name", "auto", "last"), r)) for r in rows]

@app.get("/api/msgs", dependencies=guard)
async def msgs(c: str):
    return q("select me,text from msg where conv=? order by id", c)

@app.post("/api/{action}", dependencies=guard)
async def action(action: str, d: dict):
    if action == "send":
        await send(d["c"], d["text"])
    elif action == "suggest":
        return {"text": await draft(d["c"])}
    elif action == "auto":
        q("update conv set auto=? where id=?", int(d["on"]), d["c"])
    elif action == "kb":
        q("insert into kb(text) values(?)", d["text"])
    elif action == "kbdel":
        q("delete from kb where id=?", d["id"])
    elif action == "cfg":
        for k in ("key", "model", "prompt"):
            if d.get(k):
                q("insert or replace into cfg values(?,?)", k, d[k])
    return {"ok": True}

@app.get("/api/settings", dependencies=guard)
async def settings():
    return {"model": cfg("model"), "prompt": cfg("prompt"), "kb": q("select id,text from kb")}

@app.get("/api/models", dependencies=guard)
async def models():
    r = await http.get(f"{AI_URL}/models", headers=ai_headers())
    if r.is_error:
        raise HTTPException(502, f"Không lấy được model ({r.status_code})")
    return sorted(m["id"] for m in r.json()["data"])
