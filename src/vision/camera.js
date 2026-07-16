export async function startCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  return {
    stream,
    stop() {
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    },
  };
}

/** Designed guidance per failure (DESIGN §8.3) — never a dead end. */
export function cameraErrorInfo(err) {
  const name = err?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      code: 'denied',
      title: 'Camera access is off',
      body: 'Signbridge reads signs through the camera, and the video never leaves this device. To turn it on, use the camera icon in your browser’s address bar (or the site settings) and allow camera access, then try again. You can still use speech and typing below.',
    };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
    return {
      code: 'nocamera',
      title: 'No camera found',
      body: 'This device doesn’t seem to have a camera. The speech and typing side of the conversation still works below.',
    };
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return {
      code: 'busy',
      title: 'The camera is busy',
      body: 'Another app appears to be using the camera. Close it (video calls are the usual culprit) and try again.',
    };
  }
  return {
    code: 'other',
    title: 'The camera didn’t start',
    body: 'Something went wrong starting the camera. Reloading the page usually fixes it.',
  };
}
