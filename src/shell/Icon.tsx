const paths = {
  today: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  roadmap: 'M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5Zm12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5ZM8.5 4.5H17a3.75 3.75 0 0 1 0 7.5H7a3.75 3.75 0 0 0 0 7.5h8.5',
  library: 'M4 4v16M9 4v16M14 5l5 15M3 7h2m3 10h2m4-9 2-1',
  insights: 'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4M12 17v-6m-2-2 2 2 2-2',
  actions: 'M21 11v1a9 9 0 1 1-5-8M8 11l4 4L22 4',
  goals: 'M21 12a9 9 0 1 1-9-9m4 9a4 4 0 1 1-4-4m0 4 6-6m-1 1V4l3-3v3h3l-3 3Z',
  settings: 'M10 2h4l.6 2.6 2.4 1.3 2.6-.7 2 3.5-2 1.9v2.8l2 1.9-2 3.5-2.6-.7-2.4 1.3L14 22h-4l-.6-2.6L7 18.1l-2.6.7-2-3.5 2-1.9v-2.8l-2-1.9 2-3.5 2.6.7 2.4-1.3ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  next: 'm9 6 6 6-6 6',
  book: 'M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15',
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="22" height="22" aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}
