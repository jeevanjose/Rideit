import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Card, colors, Copy, Empty, Field, Icon, Notice, Pill, Title, ui } from '@ridemate/ui';
import { api, errorText } from './api';
import { PhotoField } from './profile-photos';

type Summary = { id: string; subject: string; created: number; answered: number; name?: string };
type Page = { tickets: Summary[]; hasMore: boolean };
type Reply = { id: number; message: string; created: number };
type Ticket = { subject: string; complaint: string; photo: string | null; created: number; replies: Reply[];
  customer?: { name: string; email: string; phone: string; photo?: string } };
const timestamp = (time: number) => new Date(time).toLocaleString('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

function useSupportData<T>(path: string | undefined, token: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  useEffect(() => {
    setData(undefined); setError('');
    if (!path) return;
    let active = true;
    let loading = false;
    async function load() {
      if (loading || !path) return;
      loading = true;
      try {
        const result = await api<T>(path, { token });
        if (active) { setData(result); setError(''); }
      } catch (failure) { if (active) setError(errorText(failure)); }
      finally { loading = false; }
    }
    void load();
    const timer = setInterval(() => void load(), 8000);
    return () => { active = false; clearInterval(timer); };
  }, [path, token]);
  return { data, setData, error };
}

export function SupportTickets({ token, admin = false }: { token: string; admin?: boolean }) {
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<string>();
  const [composing, setComposing] = useState(false);
  const { data, error } = useSupportData<Page>(selection || composing ? undefined : '/support/tickets?page=' + page, token);

  if (selection) return <TicketDetails key={selection} id={selection} token={token} admin={admin} onBack={() => setSelection(undefined)} />;
  if (composing) return <NewTicket token={token} onBack={() => setComposing(false)} onCreated={(id) => {
    setComposing(false); setPage(0); setSelection(id);
  }} />;

  return <>
    <View style={ui.between}>
      <Title>{admin ? 'Support inbox' : 'My support tickets'}</Title>
      {!admin && <Button icon="add-outline" onPress={() => setComposing(true)}>Raise a ticket</Button>}
    </View>
    {!!error && <Notice error>{error}</Notice>}
    {data ? data.tickets.length ? data.tickets.map((ticket) => <Card key={ticket.id}>
      <View style={ui.between}><Title small>{ticket.subject}</Title><Pill neutral={!ticket.answered}>{ticket.answered ? 'Replied' : 'Awaiting reply'}</Pill></View>
      <Copy>{(ticket.name ? ticket.name + ' · ' : '') + timestamp(ticket.created)}</Copy>
      <Button tone="secondary" onPress={() => setSelection(ticket.id)}>Open ticket</Button>
    </Card>) : <Empty title="No support tickets" text={admin ? 'Customer complaints will appear here.' : 'Raise a ticket to contact rideit support.'} /> :
      !error && <Copy>Loading tickets…</Copy>}
    {(page > 0 || data?.hasMore) && <View style={ui.between}>
      <Button tone="secondary" disabled={!page} onPress={() => setPage(page - 1)}>Previous page</Button>
      <Copy>{'Page ' + (page + 1)}</Copy>
      <Button tone="secondary" disabled={!data?.hasMore} onPress={() => setPage(page + 1)}>Next page</Button>
    </View>}
  </>;
}

function NewTicket({ token, onBack, onCreated }: { token: string; onBack: () => void; onCreated: (id: string) => void }) {
  const [subject, setSubject] = useState('');
  const [complaint, setComplaint] = useState('');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true); setError('');
    try {
      const ticket = await api<{ id: string }>('/support/tickets', { token, method: 'POST', body: { subject, complaint, photo } });
      onCreated(ticket.id);
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <>
    <View style={ui.between}><Title>Raise a support ticket</Title><Button tone="secondary" disabled={busy} onPress={onBack}>Back to tickets</Button></View>
    <Card>
      <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={100} />
      <Field label="Describe the issue" value={complaint} onChangeText={setComplaint} multiline maxLength={2000} />
      <PhotoField label="Issue photo" value={photo} onChange={setPhoto} />
      <Copy>rideit support can see your name, contact details, and attached photo.</Copy>
      {!!error && <Notice error>{error}</Notice>}
      <Button disabled={!subject.trim() || !complaint.trim()} busy={busy} onPress={() => void submit()}>Submit ticket</Button>
    </Card>
  </>;
}

function TicketDetails({ id, token, admin, onBack }: { id: string; token: string; admin: boolean; onBack: () => void }) {
  const path = '/support/tickets/' + encodeURIComponent(id);
  const { data: ticket, setData, error } = useSupportData<Ticket>(path, token);
  const [replyError, setReplyError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function reply() {
    setBusy(true); setReplyError('');
    try {
      const saved = await api<Reply>(path + '/replies', { token, method: 'POST', body: { message } });
      setData((current) => current && (current.replies.some((item) => item.id === saved.id) ?
        current : { ...current, replies: [...current.replies, saved] }));
      setMessage('');
    } catch (failure) { setReplyError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <>
    <View style={ui.between}><Title>Support ticket</Title><Button tone="secondary" disabled={busy} onPress={onBack}>Back to tickets</Button></View>
    {!!error && <Notice error>{error}</Notice>}
    {ticket ? <>
      {ticket.customer && <Card><View style={ui.row}>
        {ticket.customer.photo ? <Image source={{ uri: ticket.customer.photo }} accessibilityLabel="Customer profile photo" style={styles.avatar} /> :
          <Icon name="person-circle-outline" size={44} />}
        <View style={ui.grow}><Title small>{ticket.customer.name}</Title>
          <Copy>{ticket.customer.email}</Copy><Copy>{ticket.customer.phone}</Copy></View>
      </View></Card>}
      <Card>
        <View style={ui.between}><Title small>{ticket.subject}</Title>
          <Pill neutral={!ticket.replies.length}>{ticket.replies.length ? 'Replied' : 'Awaiting reply'}</Pill></View>
        <Copy>{timestamp(ticket.created)}</Copy>
        <Copy>{ticket.complaint}</Copy>
        {!!ticket.photo && <Image source={{ uri: ticket.photo }} accessibilityLabel="Attached issue photo" style={styles.attachment} />}
      </Card>
      {ticket.replies.map((item) => <Card key={item.id}>
        <View style={ui.between}><Title small>rideit support</Title><Copy>{timestamp(item.created)}</Copy></View>
        <Copy>{item.message}</Copy>
      </Card>)}
      {admin && <Card>
        <Field label="Write a reply" value={message} onChangeText={setMessage} multiline maxLength={2000} />
        {!!replyError && <Notice error>{replyError}</Notice>}
        <Button icon="send-outline" disabled={!message.trim()} busy={busy} onPress={() => void reply()}>Send reply</Button>
      </Card>}
    </> : !error && <Copy>Loading ticket…</Copy>}
  </>;
}

const styles = StyleSheet.create({
  avatar: { width: 48, height: 48, borderRadius: 24 },
  attachment: { width: '100%', height: 260, resizeMode: 'contain', borderRadius: 14, backgroundColor: colors.background },
});
