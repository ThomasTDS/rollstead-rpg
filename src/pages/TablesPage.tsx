import { useEffect, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'wouter'
import { useAuth } from '../auth/auth-context'
import { Button, TextButton } from '../components/Button'
import { Field } from '../components/Field'
import { Window } from '../components/Window'
import { MAX_TABLE_NAME_LENGTH, MAX_TABLES_PER_MASTER, normalizeName } from '../lib/names'
import { UNIQUE_VIOLATION } from '../lib/postgres-errors'
import { supabase } from '../lib/supabase'
import { TableList, type TableRow } from './TableList'

type CreateError =
  'tables.invalidName' | 'tables.duplicateName' | 'tables.limitReached' | 'errors.generic'

function createErrorKey(code: string, message: string): CreateError {
  if (code === UNIQUE_VIOLATION) return 'tables.duplicateName'
  if (message === 'table_limit') return 'tables.limitReached'
  return 'errors.generic'
}

export function TablesPage() {
  const { t } = useTranslation()
  const { displayName, session } = useAuth()
  const [, navigate] = useLocation()
  const [tables, setTables] = useState<TableRow[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const [errorKey, setErrorKey] = useState<CreateError | null>(null)
  const userId = session?.user.id

  useEffect(() => {
    if (!userId) return
    let active = true
    void supabase
      .rpc('list_my_tables')
      .overrideTypes<TableRow[], { merge: false }>()
      .then(({ data, error }) => {
        if (!active) return
        setLoadFailed(Boolean(error))
        setTables(data ?? [])
      })
    return () => {
      active = false
    }
  }, [userId])

  async function createTable(event: SyntheticEvent) {
    event.preventDefault()
    const name = normalizeName(newName, MAX_TABLE_NAME_LENGTH)
    if (name === null) {
      setErrorKey('tables.invalidName')
      return
    }
    setCreating(true)
    setErrorKey(null)
    const { data, error } = await supabase.rpc('create_table', { table_name: name })
    setCreating(false)
    if (error) {
      setErrorKey(createErrorKey(error.code, error.message))
      return
    }
    navigate(`/mesas/${data}`)
  }

  return (
    <Window>
      <h1 className="text-3xl font-bold text-window-accent">{t('tables.title')}</h1>
      <p className="mt-4">{t('tables.greeting', { name: displayName })}</p>

      {loadFailed && (
        <p role="alert" className="mt-4 font-bold text-window-accent">
          {t('errors.generic')}
        </p>
      )}
      {tables?.length === 0 && !loadFailed && <p className="mt-4">{t('tables.empty')}</p>}
      {tables && tables.length > 0 && <TableList tables={tables} onReordered={setTables} />}

      <form
        onSubmit={(event) => {
          void createTable(event)
        }}
      >
        <Field
          label={t('tables.nameLabel')}
          name="tableName"
          required
          autoComplete="off"
          maxLength={MAX_TABLE_NAME_LENGTH}
          value={newName}
          onChange={(event) => {
            setNewName(event.target.value)
          }}
        />
        <Button type="submit" disabled={creating}>
          {t('tables.create')}
        </Button>
        {errorKey && (
          <p role="alert" className="mt-4 font-bold text-window-accent">
            {t(errorKey, {
              max:
                errorKey === 'tables.limitReached' ? MAX_TABLES_PER_MASTER : MAX_TABLE_NAME_LENGTH,
            })}
          </p>
        )}
      </form>

      <TextButton
        onClick={() => {
          void supabase.auth.signOut()
        }}
      >
        {t('auth.signOut')}
      </TextButton>
    </Window>
  )
}
