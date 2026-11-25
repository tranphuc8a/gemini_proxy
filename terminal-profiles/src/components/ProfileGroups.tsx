import { useMemo } from 'react'
import {
  DndContext,
  type DragEndEvent,
  useDroppable,
} from '@dnd-kit/core'
import { rectSortingStrategy, SortableContext } from '@dnd-kit/sortable'
import { ChevronDown, ChevronRight, Layers2 } from 'lucide-react'
import type { TerminalProfile } from '../types'
import ProfileCard from './ProfileCard'

interface ProfileGroupsProps {
  profiles: TerminalProfile[]
  view: 'grid' | 'list'
  collapsedGroups: string[]
  onToggleGroup: (group: string) => void
  onDragEnd: (event: DragEndEvent) => void
  onEdit: (profile: TerminalProfile) => void
  onDuplicate: (profile: TerminalProfile) => void
  onDelete: (profile: TerminalProfile) => void
  onToggleFavorite: (profile: TerminalProfile) => void
  onConnect: (profile: TerminalProfile) => void
}

function GroupLane({
  group,
  profiles,
  view,
  collapsed,
  onToggle,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleFavorite,
  onConnect,
}: Omit<ProfileGroupsProps, 'onDragEnd' | 'collapsedGroups' | 'onToggleGroup' | 'profiles'> & {
  group: string
  profiles: TerminalProfile[]
  collapsed: boolean
  onToggle: () => void
}) {
  const dropData = useMemo(() => ({ group }), [group])
  const profileIds = useMemo(() => profiles.map((profile) => profile.id), [profiles])
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group}`, data: dropData })

  return (
    <section className={`profile-group ${isOver ? 'profile-group-over' : ''}`} ref={setNodeRef}>
      <button className="profile-group-heading" aria-label={`Nhóm ${group}, ${profiles.length} hồ sơ`} aria-expanded={!collapsed} onClick={onToggle}>
        {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        <Layers2 size={16} />
        <span>{group}</span>
        <span className="count-pill">{profiles.length}</span>
        <span className="group-drop-hint">Thả hồ sơ vào đây</span>
      </button>
      {!collapsed && (
        <SortableContext items={profileIds} strategy={rectSortingStrategy}>
          <div className={`profile-grid ${view === 'list' ? 'profile-list' : ''}`}>
            {profiles.map((profile) => (
              <ProfileCard
                key={profile.id}
                profile={profile}
                view={view}
                onEdit={onEdit}
                onDuplicate={onDuplicate}
                onDelete={onDelete}
                onToggleFavorite={onToggleFavorite}
                onConnect={onConnect}
              />
            ))}
          </div>
        </SortableContext>
      )}
    </section>
  )
}

export default function ProfileGroups(props: ProfileGroupsProps) {
  const profilesByGroup = useMemo(() => {
    const grouped = new Map<string, TerminalProfile[]>()
    props.profiles.forEach((profile) => grouped.set(profile.group, [...(grouped.get(profile.group) ?? []), profile]))
    return grouped
  }, [props.profiles])
  const groups = [...profilesByGroup.keys()]
  return (
    <DndContext onDragEnd={props.onDragEnd}>
      <div className="profile-groups">
        {groups.map((group) => (
          <GroupLane
            key={group}
            {...props}
            group={group}
            profiles={profilesByGroup.get(group) ?? []}
            collapsed={props.collapsedGroups.includes(group)}
            onToggle={() => props.onToggleGroup(group)}
          />
        ))}
      </div>
    </DndContext>
  )
}
