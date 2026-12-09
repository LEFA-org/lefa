// 부품 그림 제공처: 설정이 없으면 운영은 그림 없음(허락 확인 전의 안전한 기본값), 개발 · 테스트는 BrickLink. 출처를 함께 준다
import { describe, expect, it } from 'vitest';
import { partImage, partImageProviderId, providerCredit } from '../src/lib/parts/part-image-provider';

describe('part image provider', () => {
  it('defaults to no pictures in production and to BrickLink pictures elsewhere, and an explicit setting wins', () => {
    expect(partImageProviderId({ NODE_ENV: 'production' })).toBe('none');
    expect(partImageProviderId({})).toBe('bricklink'); expect(partImageProviderId({ NODE_ENV: 'development' })).toBe('bricklink');
    expect(partImageProviderId({ NODE_ENV: 'production', PART_IMAGE_PROVIDER: 'bricklink' })).toBe('bricklink');
    expect(partImageProviderId({ PART_IMAGE_PROVIDER: ' None ' })).toBe('none');
    expect(partImageProviderId({ NODE_ENV: 'production', PART_IMAGE_PROVIDER: 'something-else' })).toBe('none'); // 모르는 값은 기본값
  });
  it('gives a BrickLink picture with its source and a link to the original, nothing when there is no colour match or the provider is none', () => {
    expect(partImage('3024', 88, 'bricklink')).toEqual({ url: 'https://img.bricklink.com/ItemImage/PN/88/3024.png', credit: { name: 'BrickLink', href: 'https://www.bricklink.com/v2/catalog/catalogitem.page?P=3024&idColor=88' } });
    expect(partImage('3024', null, 'bricklink')).toBeNull();
    expect(partImage('3024', 88, 'none')).toBeNull();
    expect(providerCredit('bricklink')).toEqual({ name: 'BrickLink', href: 'https://www.bricklink.com/' }); expect(providerCredit('none')).toBeNull();
  });
});
