'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'

export default function UserRootRedirect() {
  const params = useParams()
  useEffect(() => {
    if (params.id) {
      window.location.replace(`/admin/users/${params.id}/financeiro`)
    }
  }, [params.id])

  return <div className="p-8 text-center text-xs text-gray-500">A redirecionar para área financeira...</div>
}
