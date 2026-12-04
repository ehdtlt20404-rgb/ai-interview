import { useParams } from 'react-router';

import { InterviewChat } from '../components/InterviewChat';

export function InterviewPage() {
  const { id = '' } = useParams();
  // id가 바뀌면 상태를 새로 시작
  return <InterviewChat key={id} interviewId={id} />;
}
