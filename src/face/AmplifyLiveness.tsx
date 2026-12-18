import { Amplify } from 'aws-amplify'
import { FaceLivenessDetector } from '@aws-amplify/ui-react-liveness'
import '@aws-amplify/ui-react-liveness/styles.css'
import { amplifyOutputs } from '../config'

// Loaded only with a real backend; the detector streams with identity-pool credentials.
if (amplifyOutputs) Amplify.configure(amplifyOutputs)

export default function AmplifyLiveness(props: {
  sessionId: string
  region: string
  onComplete: () => void
  onError: (message: string) => void
  onCancel: () => void
}) {
  return (
    <FaceLivenessDetector
      sessionId={props.sessionId}
      region={props.region}
      onAnalysisComplete={async () => props.onComplete()}
      onError={(e) => props.onError(e.error?.message || 'The face check couldn’t run.')}
      onUserCancel={props.onCancel}
    />
  )
}
