import { Icon } from './Icon'

export function Loading({ message = 'Đang tải dữ liệu…' }: { message?: string }) {
  return <div role="status" className="state-message"><span className="spinner" aria-hidden="true" />{message}</div>
}

export function Empty({ title, description }: { title: string; description?: string }) {
  return <div className="state-message"><Icon name="pin" /><div><strong>{title}</strong>{description && <p>{description}</p>}</div></div>
}

export function LoadError({ retry, message = 'Không thể tải dữ liệu. Vui lòng thử lại.' }: { retry: () => void; message?: string }) {
  return (
    <div className="state-message state-error" role="alert">
      <Icon name="warning" />
      <span>{message}</span>
      <button className="button button-secondary" type="button" onClick={retry}>Thử lại</button>
    </div>
  )
}
