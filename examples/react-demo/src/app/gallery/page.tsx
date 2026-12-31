import { Examples } from './Examples'
import s from './gallery.module.css'

export default function Gallery() {
  return (
    <main className={s.page}>
      <h1>Working examples</h1>
      <Examples />
    </main>
  )
}
