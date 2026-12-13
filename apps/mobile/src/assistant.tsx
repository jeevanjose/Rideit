import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ComponentRef } from 'react';
import { Button, colors, Copy, Icon, Notice, Pill, Title, ui } from '@ridemate/ui';
import { api, errorText } from './api';
import { assistantReply } from './demo';
import { useIdentity } from './identity';
import { useDemo } from './session';

type Turn = { role: 'user' | 'model'; text: string };
export const assistantIcon = 'chatbubble-ellipses';

function TypingIndicator() {
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    const animation = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: 1050, useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    }));
    function update(reduced: boolean) {
      if (!active) return;
      animation.reset();
      if (!reduced) animation.start();
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { active = false; animation.stop(); subscription.remove(); };
  }, [phase]);

  return <View style={[styles.bubble, styles.replyBubble, styles.typing]}
    accessible accessibilityRole="progressbar" accessibilityLabel="rideit is typing" accessibilityLiveRegion="polite">
    {[0.15, 0.4, 0.65].map((peak) => <Animated.View key={peak} style={[styles.dot, {
      opacity: phase.interpolate({ inputRange: [0, Math.max(0.01, peak - 0.15), peak, peak + 0.15, 1],
        outputRange: [0.55, 0.55, 1, 0.55, 0.55] }),
    }]} />)}
  </View>;
}

export function Assistant({ onClose }: { onClose?: () => void }) {
  const { session } = useIdentity();
  const { query } = useDemo();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const sending = useRef(false);
  const token = session?.token;
  const canSend = !busy && !!question.trim();

  useEffect(() => {
    setMessages([]); setQuestion(''); setError(''); setBusy(false);
  }, [token]);

  async function send(value: string) {
    const text = value.trim();
    if (!text || sending.current) return;
    sending.current = true;
    setError(''); setBusy(true); setQuestion('');
    const next: Turn[] = [...messages, { role: 'user', text }];
    setMessages(next);
    try {
      const reply = token ? (await api<{ reply: string }>('/market/assistant', { token, method: 'POST',
        body: { messages: next.slice(-9), search: { from: query.from, to: query.to, date: query.date, seats: query.count } },
      })).reply : assistantReply(text);
      setMessages([...next, { role: 'model', text: reply }]);
    } catch (failure) {
      setMessages(messages); setQuestion(text); setError(errorText(failure));
    } finally { sending.current = false; setBusy(false); }
  }

  return <KeyboardAvoidingView style={onClose ? styles.panel : styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={ui.between}>
      <View style={ui.row}>
        <View style={styles.assistantIcon}><Icon name={assistantIcon} size={18} /></View>
        <Title small>rideit assistant</Title>
      </View>
      {onClose && <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}>
        <Icon name="close-outline" />
      </Pressable>}
    </View>
    {!token && <Pill>Demo · Sample answers</Pill>}
    <ScrollView ref={scroll} style={styles.chat} contentContainerStyle={ui.stack} keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
      {!messages.length && <Copy>{token ?
        'Find rides, compare seat availability and fares, or check the status of your requests.' :
        'Try a sample question. Sign in for the live assistant and your ride data.'}</Copy>}
      {messages.map(({ role, text }, index) => <Text key={index}
        style={[styles.bubble, role === 'user' ? styles.userBubble : styles.replyBubble]}>{text}</Text>)}
      {busy && <TypingIndicator />}
    </ScrollView>
    {!messages.length && <View style={ui.row}>
      {(token ? ['Find rides for my selected route', 'Check my booking requests', 'Show my incoming requests'] :
        ['How are fares calculated?', 'Can I board in Thrissur?']).map((prompt) =>
        <Button key={prompt} tone="secondary" disabled={busy} onPress={() => void send(prompt)}>{prompt}</Button>)}
    </View>}
    {!!error && <Notice error>{error}</Notice>}
    <View style={styles.composer}>
      <TextInput accessibilityLabel="Your question" placeholder="Ask about your ride…" placeholderTextColor={colors.quiet}
        value={question} onChangeText={setQuestion} onSubmitEditing={() => void send(question)} editable={!busy}
        returnKeyType="send" maxLength={600} style={styles.input} />
      <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !canSend }}
        disabled={!canSend} onPress={() => void send(question)}
        style={({ pressed }) => [styles.send, !canSend && styles.sendDisabled, pressed && { opacity: 0.75 }]}>
        <Icon name="arrow-up-outline" size={22} color={canSend ? colors.ink : colors.quiet} />
      </Pressable>
    </View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  page: { gap: 12 },
  panel: { width: '100%', maxWidth: 480, maxHeight: '100%', backgroundColor: colors.surface,
    borderRadius: 22, padding: 16, gap: 12, borderWidth: 1, borderColor: colors.border },
  chat: { minHeight: 70, maxHeight: 320 },
  assistantIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  bubble: { maxWidth: '90%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 19, color: colors.ink, fontSize: 14, lineHeight: 21 },
  userBubble: { alignSelf: 'flex-end', borderBottomRightRadius: 5, backgroundColor: colors.pale },
  replyBubble: { alignSelf: 'flex-start', borderBottomLeftRadius: 5, backgroundColor: colors.background },
  typing: { flexDirection: 'row', gap: 5, alignItems: 'center', paddingVertical: 13 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.blue },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 28, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.background, padding: 4 },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 12, color: colors.ink, fontSize: 14, borderRadius: 22 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  sendDisabled: { backgroundColor: colors.pale },
});
