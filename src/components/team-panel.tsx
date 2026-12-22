import { useState } from 'react'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Copy, MailPlus, Pencil, Plus, ShieldCheck, UserMinus, Users, X, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { teamOptions } from '@/lib/team.queries'
import { inviteMember, saveRole, respondInvitation, revokeInvitation, updateMember } from '@/lib/team.functions'
import { canAssignRole, invitationSchema, permissionKeys, permissionLabels, roleSchema, type membersSchema } from '@/lib/team'
import { useFormErrors } from '@/hooks/use-form-errors'
import type { z } from 'zod'

type Member = z.infer<typeof membersSchema>[number]
export function TeamPanel({ organisationId, userId }: { organisationId: string; userId: string }) {
  const { data } = useSuspenseQuery(teamOptions(organisationId))
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const invite = useServerFn(inviteMember)
  const save = useServerFn(saveRole)
  const respond = useServerFn(respondInvitation)
  const revoke = useServerFn(revokeInvitation)
  const update = useServerFn(updateMember)
  const [tab, setTab] = useState<'members' | 'invitations' | 'roles'>('members')
  const [dialog, setDialog] = useState<'invite' | 'role' | 'member' | 'deactivate' | 'revoke' | null>(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [roleId, setRoleId] = useState('')
  const [editingId, setEditingId] = useState<string | undefined>()
  const [permissions, setPermissions] = useState<(typeof permissionKeys)[number][]>([])
  const [member, setMember] = useState<Member | null>(null)
  const [inviteId, setInviteId] = useState('')
  const [busy, setBusy] = useState(false)
  const fe = useFormErrors()
  const [filter, setFilter] = useState('')
  const canInvite = data.permissions.includes('team.invite')
  const canManage = data.permissions.includes('team.manage')
  const assignable = data.roles.filter(role => canAssignRole(role.permissions, data.permissions, data.owner))
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['organisation', organisationId] })
  function open(value: typeof dialog) { fe.clear(); setDialog(value) }
  async function copyLink(id: string) {
    try { await navigator.clipboard.writeText(`${window.location.origin}/invite?invite=${id}`); toast.success('Invitation link copied') }
    catch { toast.error('Your browser could not copy the link. Please allow clipboard access.') }
  }
  async function accept(id: string, accepted: boolean) {
    setBusy(true)
    try {
      const org = await respond({ data: { invitationId: id, accept: accepted } })
      if (accepted) { await queryClient.cancelQueries(); queryClient.clear(); await navigate({ to: '/team', search: { org } }); toast.success('You joined the organisation') }
      else { await refresh(); toast.success('Invitation declined') }
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Unable to respond') }
    finally { setBusy(false) }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const invitation = dialog === 'invite' ? fe.check(invitationSchema, { organisationId, email, roleId }) : null
    const role = dialog === 'role' ? fe.check(roleSchema, { organisationId, ...(editingId ? { id: editingId } : {}), name, permissions }) : null
    if ((dialog === 'invite' && !invitation) || (dialog === 'role' && !role)) return
    setBusy(true)
    try {
      if (invitation) {
        await invite({ data: invitation }); setTab('invitations'); toast.success('Invitation created — share its link with the recipient')
      } else if (role) {
        await save({ data: role }); toast.success('Role saved')
      } else if ((dialog === 'member' || dialog === 'deactivate') && member) {
        await update({ data: { organisationId, memberId: member.id, roleId: roleId || assignable[0]?.id || member.role_id || '00000000-0000-4000-8000-000000000000', active: dialog === 'member' } }); toast.success(dialog === 'member' ? 'Member access updated' : 'Member access deactivated')
      } else if (dialog === 'revoke') {
        await revoke({ data: { organisationId, invitationId: inviteId } }); toast.success('Invitation cancelled')
      }
      setDialog(null); await refresh()
    } catch (cause) { fe.fail(cause, 'Unable to save') }
    finally { setBusy(false) }
  }
  const visibleMembers = data.members.filter(record => `${record.full_name} ${record.email ?? ''}`.toLowerCase().includes(filter.toLowerCase()))
  return <>
    {data.inbox.length > 0 && <section className="team-inbox"><div className="section-title"><h2>Invitations for you</h2><span className="status-tag">{data.inbox.length} pending</span></div>{data.inbox.map(item => <div className="invitation-row" key={item.id}><span className="org-icon"><MailPlus size={18}/></span><div className="min-w-0 flex-1"><strong>{item.organisation_name}</strong><p>{item.role_name} · Expires {new Date(item.expires_at).toLocaleDateString('en-GB')}</p></div><div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={() => accept(item.id, false)}>Decline</Button><Button disabled={busy} onClick={() => accept(item.id, true)}><Check/>Accept</Button></div></div>)}</section>}
    {!organisationId ? <div className="empty-state"><Users/><h3>No organisation memberships yet</h3><p>{data.inbox.length ? 'Your pending invitations are above.' : 'Invitations sent to your verified account email will appear here.'}</p></div> : <>
      <div className="table-toolbar"><div className="segment-group">{(['members', 'invitations', 'roles'] as const).map(value => <Button variant="ghost" key={value} className={tab === value ? 'selected' : ''} onClick={() => { setTab(value); setFilter('') }}>{value === 'members' ? 'Members' : value === 'invitations' ? 'Invitations' : 'Roles'}</Button>)}</div>{tab === 'members' && <Input className="table-search" aria-label="Search members" placeholder="Search members…" value={filter} onChange={e => setFilter(e.target.value)}/>}<div className="flex gap-2">{data.owner && tab === 'roles' && <Button onClick={() => { setName(''); setPermissions([]); setEditingId(undefined); open('role') }}><Plus/>New role</Button>}{canInvite && tab !== 'roles' && <Button onClick={() => { setEmail(''); setRoleId(assignable[0]?.id ?? ''); open('invite') }}><MailPlus/>Invite member</Button>}</div></div>
      {tab === 'members' ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>MEMBER</th><th>ROLE</th><th>ACCESS</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visibleMembers.map(item => <tr key={item.id}><td><strong>{item.full_name || item.email || 'Team member'}{item.user_id === userId ? ' (you)' : ''}</strong>{item.email && <small className="table-secondary">{item.email}</small>}</td><td>{item.is_owner && <ShieldCheck className="inline mr-1" size={13}/>} {item.role_name}</td><td><span className={item.status === 'active' ? 'status-tag' : 'neutral-tag'}>{item.status === 'active' ? 'Active' : 'Deactivated'}</span></td><td>{canManage && !item.is_owner && item.user_id !== userId && <div className="flex gap-1"><Button size="icon" variant="ghost" title="Change member access" aria-label={`Change access for ${item.full_name || item.email}`} onClick={() => { setMember(item); setRoleId(item.role_id ?? assignable[0]?.id ?? ''); open('member') }}><Pencil size={15}/></Button>{item.status === 'active' && <Button size="icon" variant="ghost" title="Deactivate access" aria-label={`Deactivate ${item.full_name || item.email}`} onClick={() => { setMember(item); setRoleId(item.role_id ?? ''); open('deactivate') }}><UserMinus size={15}/></Button>}</div>}</td></tr>)}</tbody></table>{!visibleMembers.length && <div className="empty-state"><p>No matching members.</p></div>}</div> : tab === 'invitations' ? <><div className="section-note">Link invitations · Recipients must sign in with the invited, verified email · Valid for 7 days</div><div className="data-table-wrap"><table className="data-table"><thead><tr><th>EMAIL</th><th>ROLE</th><th>STATUS</th><th>EXPIRES</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{data.invitations.map(item => { const pending = item.status === 'pending' && new Date(item.expires_at).getTime() > Date.now(); return <tr key={item.id}><td>{item.email}</td><td>{data.roles.find(role => role.id === item.role_definition_id)?.name}</td><td><span className="neutral-tag">{item.status === 'pending' && !pending ? 'Expired' : item.status}</span></td><td>{new Date(item.expires_at).toLocaleDateString('en-GB')}</td><td>{pending && <div className="flex gap-1"><Button size="icon" variant="ghost" title="Copy invitation link" aria-label={`Copy invitation for ${item.email}`} onClick={() => copyLink(item.id)}><Copy size={15}/></Button><Button size="icon" variant="ghost" title="Cancel invitation" aria-label={`Cancel invitation for ${item.email}`} onClick={() => { setInviteId(item.id); open('revoke') }}><X size={15}/></Button></div>}</td></tr> })}</tbody></table>{!data.invitations.length && <div className="empty-state"><MailPlus/><h3>No invitations yet</h3><p>{canInvite ? 'Your organisation’s invitations will appear here.' : 'Invitation management requires team permissions.'}</p></div>}</div></> : <><div className="section-note"><ShieldCheck size={15}/>Owner access is permanent; only the owner can configure roles.</div><div className="role-list"><div className="role-entry"><h3>Owner</h3><p>Full organisation access</p><span className="neutral-tag">Protected</span></div>{data.roles.map(role => <div key={role.id} className="role-entry"><div><h3>{role.name}</h3><p>{role.permissions.length ? role.permissions.map(permission => permissionLabels[permission as keyof typeof permissionLabels]).join(' · ') : 'View organisation and structure only'}</p></div>{data.owner && <Button variant="ghost" size="icon" aria-label={`Edit ${role.name} role`} title="Edit role" onClick={() => { setName(role.name); setEditingId(role.id); setPermissions(permissionKeys.filter(key => role.permissions.includes(key))); open('role') }}><Pencil size={15}/></Button>}</div>)}</div></>}
    </>}
    <Dialog open={dialog !== null} onOpenChange={value => { if (!value) setDialog(null) }}><DialogContent><DialogTitle>{dialog === 'invite' ? 'Invite a team member' : dialog === 'role' ? (editingId ? 'Edit role' : 'Create role') : dialog === 'member' ? 'Change member access' : dialog === 'revoke' ? 'Cancel invitation?' : 'Deactivate member access?'}</DialogTitle><DialogDescription>{dialog === 'invite' ? 'Share the invitation link with this person. It is usable only by their verified account email.' : dialog === 'role' ? 'Permissions apply only within this organisation. Changes also apply to existing members and pending invitations using this role.' : dialog === 'member' ? member?.full_name || member?.email : dialog === 'revoke' ? 'The recipient will no longer be able to accept this invitation.' : 'This person will lose access to this organisation. Other organisations are unaffected.'}</DialogDescription><form onSubmit={submit} className="platform-form" noValidate>{dialog === 'invite' && <label>Email address<Input type="email" autoFocus required maxLength={254} {...fe.field("email")} value={email} onChange={e => setEmail(e.target.value)}/>{fe.error("email")}</label>}{(dialog === 'invite' || dialog === 'member') && <label>Organisation role<select {...fe.field("roleId")} aria-label="Organisation role" value={roleId} onChange={e => setRoleId(e.target.value)} required><option value="" disabled>Select a role</option>{assignable.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select>{fe.error("roleId")}</label>}{dialog === 'role' && <><label>Role name<Input autoFocus required minLength={2} maxLength={80} {...fe.field("name")} value={name} onChange={e => setName(e.target.value)}/>{fe.error("name")}</label><fieldset className="permission-fields"><legend>Organisation permissions</legend>{permissionKeys.map(key => <label key={key} className="permission-option"><Checkbox checked={permissions.includes(key)} onCheckedChange={checked => setPermissions(current => checked === true ? [...current, key] : current.filter(value => value !== key))}/><span>{permissionLabels[key]}</span></label>)}</fieldset></>}{fe.summary}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" disabled={busy || ((dialog === 'invite' || dialog === 'member') && !roleId)}>{busy ? 'Saving…' : dialog === 'invite' ? 'Create invitation' : dialog === 'revoke' ? 'Cancel invitation' : dialog === 'deactivate' ? 'Deactivate access' : 'Save changes'}</Button></div></form></DialogContent></Dialog>
  </>
}