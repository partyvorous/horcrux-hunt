import { useState } from 'react'
import { Badge, Button, Card, ConfirmModal, Field, Input, SectionTitle } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import type { VolunteerRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { td, th, ErrorLine, PageHeader } from './shared'

interface LocationLite {
  id: string
  name: string
  event_id: string
  clusters: { name: string } | null
}

export function VolunteersPage() {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      const [vols, locs] = await Promise.all([
        q<VolunteerRow[]>(supabase.from('volunteers').select('id,name,phone,location_id').order('name')),
        q<LocationLite[]>(supabase.from('locations').select('id,name,event_id,clusters(name)')),
      ])
      return { vols, locs }
    },
    ['ops'],
  )
  const { busy, error, run } = useAction()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [deleting, setDeleting] = useState<VolunteerRow | null>(null)

  async function add() {
    const digits = phone.replace(/\D/g, '')
    const ok = await run('add', () => q(supabase.from('volunteers').insert({ name: name.trim(), phone: digits })))
    if (ok !== undefined) {
      setName('')
      setPhone('')
      await refresh()
    }
  }

  const locName = (id: string | null) => {
    const l = data?.locs.find((x) => x.id === id)
    return l ? `${l.name}${l.clusters ? ` · ${l.clusters.name}` : ''}` : null
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Volunteers"
        subtitle="Volunteers sign in at /volunteer with the name and number entered here, then take a location with its password."
      />
      <ErrorLine message={error ?? loadError} />

      <Card className="space-y-4 p-5">
        <SectionTitle>Add volunteer</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Mobile number">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </Field>
          <Button loading={busy === 'add'} disabled={!name.trim() || phone.replace(/\D/g, '').length < 7} onClick={() => void add()}>
            Add
          </Button>
        </div>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead className="border-b border-ink-700">
            <tr>
              <th className={th}>Volunteer</th>
              <th className={th}>Mobile</th>
              <th className={th}>Standing at</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-700">
            {(data?.vols ?? []).length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  <span className="text-parch-500">No volunteers yet.</span>
                </td>
              </tr>
            )}
            {(data?.vols ?? []).map((v) => (
              <tr key={v.id}>
                <td className={td}>{v.name}</td>
                <td className={td}>{v.phone}</td>
                <td className={td}>
                  {v.location_id ? <Badge tone="green">{locName(v.location_id) ?? 'Unknown'}</Badge> : <span className="text-parch-500">Not stationed</span>}
                </td>
                <td className={`${td} text-right`}>
                  <div className="flex justify-end gap-2">
                    {v.location_id && (
                      <Button size="sm" variant="ghost" onClick={() => void run('clear', () => rpc('admin_clear_volunteer', { p_volunteer: v.id })).then(() => refresh())}>
                        Release location
                      </Button>
                    )}
                    <Button size="sm" variant="danger" onClick={() => setDeleting(v)}>
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ConfirmModal
        open={Boolean(deleting)}
        danger
        title={`Delete ${deleting?.name}?`}
        body="They will no longer be able to sign in."
        confirmLabel="Delete"
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const v = deleting
          setDeleting(null)
          if (v) void run('del', () => q(supabase.from('volunteers').delete().eq('id', v.id))).then(() => refresh())
        }}
      />
    </div>
  )
}
