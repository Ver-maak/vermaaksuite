import { useState } from 'react'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { toast } from 'sonner'
import { FileCheck2, Save, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { kycOptions } from '@/lib/team.queries'
import { emptyKyc, kycSchema, type KycDetails } from '@/lib/kyc'
import { saveKyc } from '@/lib/kyc.functions'
import { useFormErrors } from '@/hooks/use-form-errors'
import { KycReviewStatus } from './workspace-notices'

export function KycPanel({ organisationId, organisationName }: { organisationId: string; organisationName: string }) {
  const { data } = useSuspenseQuery(kycOptions(organisationId))
  const [form, setForm] = useState<KycDetails>(() => ({ ...emptyKyc, legal_name: organisationName, ...(data ? {
    legal_name: data.legal_name, trading_name: data.trading_name, business_type: data.business_type, registration_number: data.registration_number, tax_id: data.tax_id,
    incorporation_date: data.incorporation_date ?? '', registered_address: data.registered_address, city: data.city, country: data.country, website: data.website,
    contact_name: data.contact_name, contact_email: data.contact_email, contact_phone: data.contact_phone, business_description: data.business_description, beneficial_owners: data.beneficial_owners,
  } : {}) }))
  const [attested, setAttested] = useState(false)
  const [busy, setBusy] = useState(false)
  const fe = useFormErrors()
  const save = useServerFn(saveKyc)
  const queryClient = useQueryClient()
  function field(key: keyof KycDetails, label: string, type = 'text') {
    return <label key={key}>{label}<Input name={key} {...fe.field(`details.${key}`)} type={type} value={form[key]} onChange={e => { setAttested(false); setForm(current => ({ ...current, [key]: e.target.value })) }} maxLength={key === 'contact_phone' ? 40 : key === 'website' ? 300 : key === 'contact_email' ? 254 : 120}/>{fe.error(`details.${key}`)}</label>
  }
  async function submit(declare: boolean) {
    const parsed = fe.check(kycSchema, { organisationId, details: form, declare })
    if (!parsed) return
    if (declare && !attested) { fe.fail(new Error('Confirm your declaration first.'), ''); return }
    setBusy(true)
    try { await save({ data: parsed }); await queryClient.invalidateQueries({ queryKey: ['organisation', organisationId] }); await queryClient.invalidateQueries({ queryKey: ['identity'] }); setAttested(false); toast.success(declare ? 'Organisation details self-declared' : 'Draft saved') }
    catch (cause) { fe.fail(cause, 'Unable to save details') }
    finally { setBusy(false) }
  }
  return <><KycReviewStatus organisationId={organisationId}/><div className="kyc-status"><FileCheck2 size={22}/><div><strong>{data?.declaration_status === 'self_declared' ? 'Self-declared' : 'Draft organisation details'}</strong><p>Not independently verified{data?.declared_at ? ` · Declared ${new Date(data.declared_at).toLocaleDateString('en-GB')}` : ''}</p></div><span className="neutral-tag">KYC</span></div>
    <form className="platform-form kyc-form" noValidate onSubmit={e => { e.preventDefault(); void submit(false) }}>
      <fieldset><legend>Business identity</legend><div className="kyc-grid">{field('legal_name', 'Registered / legal name')}{field('trading_name', 'Trading name (optional)')}<label>Business type<select aria-label="Business type" {...fe.field("details.business_type")} name="business_type" value={form.business_type} onChange={e => { setAttested(false); setForm({ ...form, business_type: e.target.value }) }}><option value="">Select business type</option>{['Limited company', 'Sole proprietor', 'Partnership', 'Non-governmental organisation', 'Public institution', 'Other'].map(type => <option key={type}>{type}</option>)}</select>{fe.error("details.business_type")}</label>{field('incorporation_date', 'Incorporation date (optional)', 'date')}{field('registration_number', 'Business registration number (if registered)')}{field('tax_id', 'Tax identification number (if applicable)')}</div></fieldset>
      <fieldset><legend>Registered address</legend><label>Street / physical address<Textarea {...fe.field("details.registered_address")} name="registered_address" maxLength={500} value={form.registered_address} onChange={e => { setAttested(false); setForm({ ...form, registered_address: e.target.value }) }}/>{fe.error("details.registered_address")}</label><div className="kyc-grid">{field('city', 'City / district')}{field('country', 'Country')}</div></fieldset>
      <fieldset><legend>Business contact</legend><div className="kyc-grid">{field('contact_name', 'Contact person')}{field('contact_email', 'Business email', 'email')}{field('contact_phone', 'Business telephone', 'tel')}{field('website', 'Website (optional)', 'url')}</div></fieldset>
      <fieldset><legend>Business activity & ownership</legend><label>Business activity<Textarea maxLength={2000} {...fe.field("details.business_description")} name="business_description" value={form.business_description} onChange={e => { setAttested(false); setForm({ ...form, business_description: e.target.value }) }}/>{fe.error("details.business_description")}</label><label>Beneficial owners / controlling persons (names and ownership percentages)<Textarea maxLength={2000} {...fe.field("details.beneficial_owners")} name="beneficial_owners" value={form.beneficial_owners} onChange={e => { setAttested(false); setForm({ ...form, beneficial_owners: e.target.value }) }}/>{fe.error("details.beneficial_owners")}</label></fieldset>
      <div className="declaration-section"><label className="permission-option"><Checkbox checked={attested} onCheckedChange={checked => setAttested(checked === true)}/><span>I am authorised to provide these details and confirm they are accurate to the best of my knowledge.</span></label><p>Business and contact details are required for self-declaration. Registration, tax and ownership information may be left blank where not applicable.</p></div>
      {fe.summary}<div className="form-actions"><Button variant="outline" disabled={busy} type="submit"><Save/>Save draft</Button><Button disabled={busy || !attested} type="button" onClick={() => submit(true)}><ShieldCheck/>Save declaration</Button></div>
    </form>
  </>
}