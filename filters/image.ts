// ensure the images filter runs after all html filters
export default function image(htmlContent: string) {
  // TODO download the images and optimize them before saving them.
  console.log('image', htmlContent);
}
