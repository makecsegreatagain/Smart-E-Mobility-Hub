import { Link } from 'react-router'
import { useAuth } from '../auth'
import { Icon } from './Icon'

export function RentalEntry({ vehicleId, pickupHub, returnHub, label = 'Đặt xe', className = '' }: {
  vehicleId: string
  pickupHub: string
  returnHub?: string
  label?: string
  className?: string
}) {
  const { session } = useAuth()
  if (session.status === 'authenticated' && session.account.role !== 'USER') return null

  const query = new URLSearchParams({ vehicleId, pickupHub })
  if (returnHub) query.set('returnHub', returnHub)

  return <Link className={`button button-primary ${className}`} to={`/user/bookings/new?${query}`}>{label}<Icon name="arrow" size={17} /></Link>
}
