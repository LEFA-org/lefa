// 오픈소스 고지 (/licenses): 앱에 실어 보내는 글꼴의 저작권 표시 · 라이선스. SIL OFL 1.1은 글꼴을 함께 배포할 때 저작권 표시와 라이선스 전문을 같이 주라고 한다.
// 이 파일의 글은 각 패키지의 LICENSE(OFL.txt)에서 그대로 옮긴 것이다 — 고치지 않는다. 패키지를 올리거나 글꼴을 더하면 apps/api/test/open-source-notices.test.ts가 어긋남을 잡는다.

export type FontNotice = {
  /** 패키지 이름 (apps/web/package.json) */
  pkg: string;
  /** 쓰는 이름 */
  name: string;
  /** 심은 버전 — package.json과 같아야 한다 */
  version: string;
  spdx: 'OFL-1.1';
  /** 패키지 LICENSE 맨 위의 저작권 줄 */
  copyright: string;
  /** 원본 글꼴 · 패키지 소개 주소 */
  url: string;
};

export const FONT_NOTICES: readonly FontNotice[] = [
  { pkg: 'wanted-sans', name: 'Wanted Sans', version: '1.0.3', spdx: 'OFL-1.1', copyright: 'Copyright 2024 The Wanted Sans Project Authors (https://github.com/wanteddev/wanted-sans)', url: 'https://github.com/wanteddev/wanted-sans' },
  { pkg: '@fontsource/noto-serif-kr', name: 'Noto Serif KR', version: '5.3.2', spdx: 'OFL-1.1', copyright: 'Google Inc.', url: 'https://fontsource.org/fonts/noto-serif-kr' },
  { pkg: '@fontsource/noto-serif-jp', name: 'Noto Serif JP', version: '5.3.2', spdx: 'OFL-1.1', copyright: 'Google Inc.', url: 'https://fontsource.org/fonts/noto-serif-jp' },
  { pkg: '@fontsource/black-han-sans', name: 'Black Han Sans', version: '5.3.1', spdx: 'OFL-1.1', copyright: 'Copyright 2015 The Black Han Sans Project Authors (https://github.com/zesstype/Black-Han-Sans)', url: 'https://fontsource.org/fonts/black-han-sans' },
  { pkg: '@fontsource/zen-maru-gothic', name: 'Zen Maru Gothic', version: '5.3.2', spdx: 'OFL-1.1', copyright: 'Copyright 2021 The Zen Maru Gothic Authors (https://github.com/googlefonts/zen-marugothic)', url: 'https://fontsource.org/fonts/zen-maru-gothic' },
  { pkg: '@fontsource/jua', name: 'Jua', version: '5.3.1', spdx: 'OFL-1.1', copyright: 'Copyright 2018 The BM JUA Project Authors', url: 'https://fontsource.org/fonts/jua' },
  { pkg: '@fontsource/nanum-pen-script', name: 'Nanum Pen Script', version: '5.3.1', spdx: 'OFL-1.1', copyright: 'Copyright © 2010 NHN Corporation. All rights reserved. Font designed by Sandoll Communications Inc.', url: 'https://fontsource.org/fonts/nanum-pen-script' },
];

/** SIL Open Font License 1.1 전문 (영어 그대로) */
export const OFL_1_1 = `
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
`.trim();
