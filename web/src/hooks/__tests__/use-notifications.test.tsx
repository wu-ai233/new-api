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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useNotificationStore } from '@/stores/notification-store'

const api = vi.hoisted(() => ({
  get: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  api,
  getNotice: async () =>
    (await api.get('/api/notice')) as {
      success: boolean
      data?: string
    },
}))

import { useNotifications } from '../use-notifications'

function wrapper(queryClient: QueryClient) {
  return function QueryWrapper(props: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {props.children}
      </QueryClientProvider>
    )
  }
}

function statusWith(announcements: Array<Record<string, unknown>>) {
  return {
    success: true,
    data: { announcements_enabled: true, announcements },
  }
}

let queryClient: QueryClient

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  useNotificationStore.setState({
    lastReadNotice: '',
    readAnnouncementKeys: [],
    closedUntilDate: null,
  })
  api.get.mockReset()
  api.get.mockImplementation(async (url: string) => {
    if (url === '/api/notice') {
      return { data: { success: true, data: '' } }
    }
    if (url === '/api/status') {
      return { data: statusWith([]) }
    }
    throw new Error(`Unexpected GET ${url}`)
  })
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  useNotificationStore.setState({
    lastReadNotice: '',
    readAnnouncementKeys: [],
    closedUntilDate: null,
  })
  vi.useRealTimers()
})

describe('useNotifications', () => {
  it('shows a badge for an announcement published after the page opened', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = renderHook(() => useNotifications(), {
      wrapper: wrapper(queryClient),
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.unreadCount).toBe(0)

    // An administrator publishes a new announcement while the user stays put.
    api.get.mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: '' } }
      }
      expect(url).toBe('/api/status')
      return {
        data: statusWith([
          {
            id: 1,
            content: 'Scheduled maintenance tonight',
            publishDate: '2026-12-03T00:00:00Z',
            type: 'default',
          },
        ]),
      }
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 1000 + 1)
    })

    await waitFor(() => expect(result.current.unreadCount).toBe(1))
  })

  it('clears the announcement badge once it is marked read', async () => {
    api.get.mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: '' } }
      }
      expect(url).toBe('/api/status')
      return {
        data: statusWith([
          {
            id: 7,
            content: 'New pricing is live',
            publishDate: '2026-12-03T00:00:00Z',
            type: 'success',
          },
        ]),
      }
    })
    const { result } = renderHook(() => useNotifications(), {
      wrapper: wrapper(queryClient),
    })

    await waitFor(() => expect(result.current.unreadCount).toBe(1))

    act(() => {
      result.current.openPopover('announcements')
    })

    await waitFor(() => expect(result.current.unreadCount).toBe(0))
  })
})
