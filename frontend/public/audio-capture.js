// FR-VOICE-01: PCM16 mono capture; microphone samples never enter persistent storage.
class InterviewCapture extends AudioWorkletProcessor {
  constructor(options) { super(); this.samples=[]; this.phase=0; this.sum=0; this.count=0; this.rate=options.processorOptions?.sampleRate===24000?24000:16000; this.chunk=Math.round(this.rate/10); }
  process(inputs) {
    const channel=inputs[0]?.[0]; if(!channel)return true;
    const ratio=sampleRate/this.rate;
    for(const sample of channel){this.sum+=sample;this.count++;this.phase++;
      if(this.phase>=ratio){this.samples.push(Math.max(-1,Math.min(1,this.sum/this.count)));this.phase-=ratio;this.sum=0;this.count=0;}
    }
    if(this.samples.length>=this.chunk){const out=new Int16Array(this.chunk);let power=0;for(let i=0;i<this.chunk;i++){const x=this.samples[i];out[i]=x<0?x*32768:x*32767;power+=x*x;}this.samples.splice(0,this.chunk);this.port.postMessage({pcm:out.buffer,rms:Math.sqrt(power/this.chunk)},[out.buffer]);}
    return true;
  }
}
registerProcessor('interview-capture',InterviewCapture);
