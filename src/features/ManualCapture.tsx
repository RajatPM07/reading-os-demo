import { InsightCapture } from './insights/InsightCapture.tsx'
import { InsightList } from './insights/InsightList.tsx'
import { LibraryPanel } from './library/LibraryPanel.tsx'
import { useCaptureRecords } from './records.ts'
import type { CaptureService } from './request.ts'
import { upsert } from './state.ts'

type Props = {
  service: CaptureService
  /** Verified ID of the signed-in user. The shell must unmount this component on sign-out. */
  subject: string
  goalId: string
  now?: () => number
}

/** The key removes every list, draft and pending result at once when the signed-in user changes. */
export function ManualCapture(props: Props) {
  return <Capture key={props.subject} {...props} />
}

function Capture({ service, subject, goalId, now }: Props) {
  const records = useCaptureRecords(service, subject)
  return (
    <>
      <LibraryPanel service={service} subject={subject} {...(now && { now })}>
        {book => (
          <InsightCapture service={service} goalId={goalId} book={book}
            onSaved={insight => records.insights.change(all => upsert(all, insight, row => row))} />
        )}
      </LibraryPanel>
      <InsightList service={service} goalId={goalId} records={records} />
    </>
  )
}
