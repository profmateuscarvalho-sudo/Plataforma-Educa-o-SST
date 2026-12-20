import { useMemo, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Check, ChevronsUpDown, UserRound } from 'lucide-react'
import { Instructor } from '@/types'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'

interface Props {
  instructors: Instructor[]
  value: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}

/** PASSO 1B: seleção múltipla de professores (foto + nome) para o curso. */
export function InstructorMultiSelect({ instructors, value, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const selected = useMemo(
    () => value.map((id) => instructors.find((i) => i.id === id)).filter(Boolean) as Instructor[],
    [value, instructors],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return instructors
    return instructors.filter((i) => i.name.toLowerCase().includes(q))
  }, [instructors, query])

  const toggle = (id: string) => {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  }

  const remove = (id: string) => {
    onChange(value.filter((v) => v !== id))
  }

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn(
              'w-full justify-between font-normal',
              !selected.length && 'text-muted-foreground',
            )}
            disabled={disabled}
          >
            {selected.length
              ? `${selected.length} professor(es) selecionado(s)`
              : 'Selecione os professores'}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-[--radix-popover-trigger-width]" align="start">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Buscar professor..."
              value={query}
              onValueChange={setQuery}
            />
            <CommandList>
              <CommandEmpty>Nenhum professor encontrado.</CommandEmpty>
              <CommandGroup>
                {filtered.map((i) => (
                  <CommandItem key={i.id} value={i.id} onSelect={() => toggle(i.id)}>
                    <span
                      className={cn(
                        'mr-2 flex h-5 w-5 items-center justify-center rounded-sm border',
                        value.includes(i.id)
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'border-input',
                      )}
                    >
                      {value.includes(i.id) && <Check className="h-4 w-4" />}
                    </span>
                    {i.photo ? (
                      <img
                        src={pb.files.getUrl(i, i.photo, { thumb: '100x100' })}
                        alt={i.name}
                        className="mr-2 h-7 w-7 rounded-full object-cover"
                      />
                    ) : (
                      <span className="mr-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-100">
                        <UserRound className="h-4 w-4 text-slate-400" />
                      </span>
                    )}
                    <span className="truncate">{i.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((i) => (
            <Badge
              key={i.id}
              variant="secondary"
              className="flex items-center gap-1.5 py-1 pl-1 pr-2"
            >
              {i.photo ? (
                <img
                  src={pb.files.getUrl(i, i.photo, { thumb: '100x100' })}
                  alt={i.name}
                  className="h-5 w-5 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-200">
                  <UserRound className="h-3 w-3 text-slate-500" />
                </span>
              )}
              <span className="text-xs font-medium">{i.name}</span>
              <button
                type="button"
                onClick={() => remove(i.id)}
                className="ml-0.5 rounded-full text-slate-400 hover:text-red-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                aria-label={`Remover ${i.name}`}
              >
                ×
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}
