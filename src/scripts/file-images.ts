/**
 * Images envoyées au processeur graphique et pas encore finies. Certains navigateurs laissent un moteur en envoyer sans limite :
 * sur un appareil lent elles s'empilent, et tout le reste (clic, changement de page) attend derrière elles plusieurs secondes.
 */
export class FileImages {
  private enCours: WebGLSync[] = [];
  private finir!: () => void;
  /** La première image est finie : elle demande bien plus de temps que les suivantes, le processeur graphique y prépare ses calculs. */
  readonly premiere = new Promise<void>((ok) => (this.finir = ok));
  constructor(private gl: WebGL2RenderingContext) {}

  /** Peut-on envoyer une image de plus ? Un appareil rapide en prépare deux à la fois, un appareil lent une seule. */
  libre(lent: boolean) {
    const { gl } = this;
    if (gl.isContextLost()) this.enCours = [];
    while (this.enCours.length && gl.getSyncParameter(this.enCours[0]!, gl.SYNC_STATUS) === gl.SIGNALED) {
      gl.deleteSync(this.enCours.shift()!);
      this.finir();
    }
    return this.enCours.length < (lent ? 1 : 2);
  }

  /** À appeler juste après avoir dessiné. */
  ajouter() {
    const repere = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (repere) this.enCours.push(repere);
    this.gl.flush();
  }
}
