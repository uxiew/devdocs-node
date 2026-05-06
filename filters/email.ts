export default function email(htmlContent: string) {
  this.css('.__cf_email__').each((_i, el) => {
    let str = this.$(el).data('cfemail') as string;

    let mask = hexToDec(`0x${str.slice(0, 2)}`);
    let result = '';

    forEachSlice(Array.from(str.slice(2)), 2, (slice) => {
      result += `%0${decToHex(hexToDec(`0x${slice.join('')}`) ^ mask)}`.slice(
        -2
      );
    });

    //   D--EBUG--
    console.log('__cf_email__', result);
    return this.$(el).data('cfemail', decodeURIComponent(result));
  });
}
