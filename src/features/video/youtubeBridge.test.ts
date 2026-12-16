import { describe, expect, it } from 'vitest';
import { parseYoutubeMessage, withYoutubeApi } from './youtubeBridge';

describe('withYoutubeApi', () => {
  it('agrega la API y el origen solo a direcciones de YouTube', () => {
    const url = new URL(
      withYoutubeApi(
        'https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0',
        'https://studiare.com.mx',
      ),
    );
    expect(url.searchParams.get('enablejsapi')).toBe('1');
    expect(url.searchParams.get('origin')).toBe('https://studiare.com.mx');
    expect(url.searchParams.get('rel')).toBe('0');
    // Sin la barra ni el teclado de YouTube
    expect(url.searchParams.get('controls')).toBe('0');
    expect(url.searchParams.get('disablekb')).toBe('1');
    expect(url.searchParams.get('fs')).toBe('0');
    const bunny = 'https://player.mediadelivery.net/embed/1/2?token=x';
    expect(withYoutubeApi(bunny, 'https://studiare.com.mx')).toBe(bunny);
    expect(withYoutubeApi('no es dirección', 'https://studiare.com.mx')).toBe('no es dirección');
  });
});

describe('parseYoutubeMessage', () => {
  it('traduce el tiempo y el estado a los eventos del puente', () => {
    expect(
      parseYoutubeMessage(
        JSON.stringify({
          event: 'infoDelivery',
          info: { currentTime: 12.5, duration: 300, playerState: 1 },
        }),
      ),
    ).toEqual([{ type: 'timeupdate', seconds: 12.5, duration: 300 }, { type: 'play' }]);
    expect(parseYoutubeMessage({ event: 'onStateChange', info: 2 })).toEqual([{ type: 'pause' }]);
    expect(parseYoutubeMessage({ event: 'onStateChange', info: 0 })).toEqual([{ type: 'ended' }]);
    expect(parseYoutubeMessage({ event: 'onReady' })).toEqual([{ type: 'ready' }]);
  });

  it('ignora lo que no es del protocolo o trae datos raros', () => {
    expect(parseYoutubeMessage('{roto')).toBeNull();
    expect(parseYoutubeMessage({ context: 'player.js', event: 'timeupdate' })).toBeNull();
    expect(parseYoutubeMessage({ event: 'infoDelivery', info: { currentTime: 'x' } })).toEqual([]);
    expect(parseYoutubeMessage({ event: 'infoDelivery', info: { currentTime: Infinity } })).toEqual(
      [],
    );
    expect(parseYoutubeMessage(null)).toBeNull();
  });
});
