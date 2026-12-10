import { redirect } from 'react-router';

// /studio/founding · /studio/founding-creators: 사람들이 짐작해 치는 주소. 진짜 화면은 /founding-creators (Studio 밖의 공개 화면)
export const loader = () => redirect('/founding-creators');
