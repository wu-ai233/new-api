/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

// Groups are stored and billed by their key, so only the label is translated.
// A group missing here keeps its own name, which is what custom groups need.
const GROUP_LABEL_KEYS: Record<string, string> = {
  default: 'Default group',
  vip: 'VIP',
  svip: 'SVIP',
}

/**
 * Translation key for a group's display label, or null when the key has no
 * known label. Callers edit the group key itself, so this is only for
 * read-only display.
 */
export function getKnownGroupLabelKey(group?: string | null): string | null {
  const name = group?.trim()
  if (!name) return null
  return GROUP_LABEL_KEYS[name] ?? null
}
