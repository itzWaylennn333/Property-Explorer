declare namespace L {
  function map(element: HTMLElement | string, options?: any): any;
  function tileLayer(urlTemplate: string, options?: any): any;
  function latLng(lat: number, lng: number): any;
  function latLngBounds(southWest: any, northEast: any): any;
}

declare global {
  interface Window {
    L: typeof L;
  }
}
