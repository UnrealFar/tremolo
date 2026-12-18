class PickDetector extends AudioWorkletProcessor {
  floor = 0.002;
  previous = 0;
  last = -Infinity;
  warmUntil = currentTime + 0.12;

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel?.length) return true;
    let energy = 0;
    for (const sample of channel) energy += sample * sample;
    const rms = Math.sqrt(energy / channel.length);
    const time = (currentFrame + channel.length / 2) / sampleRate;
    if (time >= this.warmUntil && time - this.last >= 0.085 &&
        rms > Math.max(0.004, this.floor * 3, this.previous * 1.65)) {
      this.last = time;
      this.port.postMessage(time);
    }
    this.floor += (rms - this.floor) * (rms < this.floor ? 0.035 : 0.004);
    this.previous = rms;
    return true;
  }
}
registerProcessor('pick-detector', PickDetector);
