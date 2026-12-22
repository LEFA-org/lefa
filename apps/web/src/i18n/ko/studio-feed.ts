// 작품 편집기 "기록·게시물" 탭 (work-feed): 이 작품의 사진 · 제작 기록 · 게시물을 한 목록으로. 해요체, 변수 뒤 조사 자리표시 없음
// 'Photos' · 'Build Log' · 'Posts' · 'Drafts' · 'Photo' · 'Post' · 'Published' · 'Followers' · 'Only me' · 'Draft' · 'Hidden' · 'All' · 'Add photos' · 'Write a build log entry' · 'No text' · 'Try again' · 'Loading…'은 기존 키를 그대로 쓴다
import type { Catalog } from '..';

export const studioFeed: Catalog = {
  'Log & posts': '기록·게시물',
  'Photos, build log entries and posts linked to this work, newest first. Open one to edit it.': '이 작품의 사진, 제작 기록, 게시물이 최신순으로 모여 있어요. 하나를 열면 바로 고칠 수 있어요.',
  'Photos, build log entries and posts linked to this work in one list, newest first. Open one to edit it.': '이 작품의 사진, 제작 기록, 게시물을 한 목록에서 최신순으로 볼 수 있어요. 하나를 열면 바로 고칠 수 있어요.',
  'Photos {photos} · Build Log {logs} · Posts {posts} · Drafts {drafts}': '사진 {photos} · 제작 기록 {logs} · 게시물 {posts} · 초안 {drafts}',
  'Filter the list': '목록 거르기',
  'Couldn’t load this list.': '목록을 불러오지 못했어요.',
  'Add photos, or write a build log entry for this work. They show up here, newest first.': '사진을 올리거나 제작 기록을 써 보세요. 여기에 최신순으로 모여요.',
  'Nothing matches this filter': '이 조건에 맞는 항목이 없어요',
  'Show all': '전체 보기',
  'Photos, build log entries and posts': '사진, 제작 기록, 게시물 목록',
  'Show more': '더 보기',
  'Not published yet': '아직 공개 전',
  'Shows on the work page after you publish changes': '변경 사항을 공개하면 작품 페이지에 보여요',
  'Shows on the work page after you publish this work': '작품을 공개하면 작품 페이지에 보여요',
  'Visitors see {n}': '방문자에게 보이는 것 {n}개',
  '{n} after you publish changes': '변경 사항을 공개하면 {n}개',
  '{n} once this work is public or link-only': '작품을 전체 공개나 링크 공개로 바꾸면 {n}개',
  '{n} after you publish this work': '작품을 공개하면 {n}개',
  '{n} for followers only': '팔로워에게만 {n}개',
  '{n} not shown (drafts, Only me, hidden)': '안 보이는 것 {n}개(초안, 나만 보기, 숨김)',
  'Shows on the work page once this work is public or link-only': '작품을 전체 공개나 링크 공개로 바꾸면 작품 페이지에 보여요',
  'File {n}': '파일 {n}',
};
