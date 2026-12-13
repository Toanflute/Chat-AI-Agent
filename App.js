import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Pressable, FlatList, ScrollView, Switch, Alert, KeyboardAvoidingView, BackHandler } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Store from 'expo-secure-store';

const BLUE = '#0866ff', SOFT = '#f0f2f5';
const fail = e => Alert.alert('Lỗi', e.message);
const Btn = ({ t, on, blue }) => (
  <Pressable onPress={() => Promise.resolve(on()).catch(fail)} style={{ backgroundColor: blue ? BLUE : SOFT, borderRadius: 18, padding: 10, margin: 3 }}>
    <Text style={{ color: blue ? '#fff' : '#000', textAlign: 'center' }}>{t}</Text>
  </Pressable>
);
const Input = p => <TextInput placeholderTextColor="#888" autoCapitalize="none" {...p} style={[{ backgroundColor: SOFT, color: '#000', borderRadius: 18, padding: 12, margin: 3 }, p.style]} />;

async function request({ url, token }, path, body) {
  const r = await fetch(`${url}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-token': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || 'Lỗi máy chủ');
  return d;
}
function usePoll(fn) {
  useEffect(() => {
    const go = () => fn().catch(() => {});
    go();
    const t = setInterval(go, 4000);
    return () => clearInterval(t);
  }, []);
}

function Login({ done }) {
  const [url, setUrl] = useState('https://'), [token, setToken] = useState('');
  return <View style={{ padding: 16 }}>
    <Text style={{ fontSize: 28, fontWeight: 'bold' }}>Gộp Chat</Text>
    <Input value={url} onChangeText={setUrl} placeholder="Địa chỉ máy chủ" />
    <Input value={token} onChangeText={setToken} placeholder="Mật khẩu (APP_TOKEN)" secureTextEntry />
    <Btn blue t="Đăng nhập" on={async () => {
      const c = { url: url.trim().replace(/\/+$/, ''), token };
      if (!c.url.startsWith('https://')) throw new Error('Địa chỉ phải bắt đầu bằng https://');
      await request(c, 'settings');
      await Store.setItemAsync('cred', JSON.stringify(c));
      done(c);
    }} />
  </View>;
}

function List({ api, open, settings }) {
  const [list, setList] = useState([]), [f, setF] = useState('');
  usePoll(async () => setList(await api('convs')));
  return <View style={{ flex: 1, padding: 10 }}>
    <Text style={{ fontSize: 26, fontWeight: 'bold' }}>Đoạn chat</Text>
    <View style={{ flexDirection: 'row' }}>
      {[['Tất cả', ''], ['Telegram', 'tg'], ['Fanpage', 'fb']].map(([t, v]) => <Btn key={v} t={t} blue={f === v} on={() => setF(v)} />)}
      <Btn t="⚙️" on={settings} />
    </View>
    <FlatList data={list.filter(c => c.id.startsWith(f))} keyExtractor={c => c.id} ListEmptyComponent={<Text>Chưa có tin nhắn.</Text>}
      renderItem={({ item: c }) => <Pressable onPress={() => open(c)} style={{ paddingVertical: 12 }}>
        <Text style={{ fontWeight: 'bold', fontSize: 16 }}>{c.name}</Text>
        <Text numberOfLines={1} style={{ color: '#666' }}>{c.id.startsWith('tg') ? 'Telegram' : 'Fanpage'}: {c.last}</Text>
      </Pressable>} />
  </View>;
}

function Chat({ api, conv, back }) {
  const [msgs, setMsgs] = useState([]), [text, setText] = useState(''), [auto, setAuto] = useState(!!conv.auto);
  const load = async () => setMsgs(await api('msgs?c=' + encodeURIComponent(conv.id)));
  usePoll(load);
  return <View style={{ flex: 1, padding: 8 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Btn t="‹" on={back} /><Text numberOfLines={1} style={{ flex: 1, fontWeight: 'bold' }}>{conv.name}</Text>
      <Text>AI tự trả lời</Text>
      <Switch value={auto} onValueChange={on => api('auto', { c: conv.id, on }).then(() => setAuto(on)).catch(fail)} />
    </View>
    <FlatList inverted data={[...msgs].reverse()} keyExtractor={(_, i) => String(msgs.length - i)}
      renderItem={({ item: [me, t] }) => <View style={{ alignSelf: me ? 'flex-end' : 'flex-start', backgroundColor: me ? BLUE : SOFT, borderRadius: 18, padding: 10, margin: 3, maxWidth: '80%' }}>
        <Text style={{ color: me ? '#fff' : '#000' }}>{t}</Text>
      </View>} />
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Btn t="✨" on={async () => setText((await api('suggest', { c: conv.id })).text)} />
      <Input style={{ flex: 1, maxHeight: 100 }} multiline value={text} onChangeText={setText} placeholder="Aa" />
      <Btn blue t="Gửi" on={async () => { if (!text.trim()) return; await api('send', { c: conv.id, text }); setText(''); await load(); }} />
    </View>
  </View>;
}

function Settings({ api, back, logout }) {
  const [s, setS] = useState({ model: '', prompt: '', kb: [] }), [key, setKey] = useState(''), [models, setModels] = useState([]), [kb, setKb] = useState('');
  const load = async () => setS(await api('settings'));
  useEffect(() => { load().catch(fail); }, []);
  const save = () => api('cfg', { key, model: s.model, prompt: s.prompt });
  return <ScrollView style={{ padding: 10 }} keyboardShouldPersistTaps="handled">
    <Btn t="‹ Quay lại" on={back} />
    <Input value={key} onChangeText={setKey} secureTextEntry placeholder="API key (trống = giữ nguyên)" />
    <Input value={s.model} onChangeText={model => setS({ ...s, model })} placeholder="Tên model" />
    <Btn t="Tải danh sách model" on={async () => { await api('cfg', { key }); setModels(await api('models')); }} />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{models.map(m => <Btn key={m} t={m} blue={s.model === m} on={() => setS({ ...s, model: m })} />)}</View>
    <Input multiline value={s.prompt} onChangeText={prompt => setS({ ...s, prompt })} placeholder="Cách AI trả lời" />
    <Btn blue t="Lưu cài đặt" on={async () => { await save(); Alert.alert('Đã lưu'); }} />
    <Input multiline value={kb} onChangeText={setKb} placeholder="Kiến thức mới cho AI" />
    <Btn t="Thêm kiến thức" on={async () => { if (!kb.trim()) return; await api('kb', { text: kb }); setKb(''); await save(); await load(); }} />
    {s.kb.map(([id, t]) => <View key={id}><Text style={{ marginTop: 10 }}>{t}</Text><Btn t="Xóa" on={async () => { await api('kbdel', { id }); await save(); await load(); }} /></View>)}
    <Btn t="Đăng xuất" on={logout} />
  </ScrollView>;
}

export default function App() {
  const [cred, setCred] = useState(null), [page, setPage] = useState(null);
  useEffect(() => { Store.getItemAsync('cred').then(v => v && setCred(JSON.parse(v))); }, []);
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => { if (!page) return false; setPage(null); return true; });
    return () => h.remove();
  }, [page]);
  const api = (p, b) => request(cred, p, b);
  const back = () => setPage(null);
  const logout = async () => { await Store.deleteItemAsync('cred'); setPage(null); setCred(null); };
  return <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {!cred ? <Login done={setCred} />
        : page === 'set' ? <Settings api={api} back={back} logout={logout} />
        : page ? <Chat api={api} conv={page} back={back} />
        : <List api={api} open={setPage} settings={() => setPage('set')} />}
    </KeyboardAvoidingView>
  </SafeAreaView></SafeAreaProvider>;
}
