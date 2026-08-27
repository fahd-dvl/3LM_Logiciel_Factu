import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);

  constructor(private configService: ConfigService) {}

  private get agentUrl(): string {
    // ex: http://localhost:8000 en dev — à ajouter dans ton .env NestJS
    return this.configService.get<string>('PYTHON_AGENT_URL') || 'http://localhost:8000';
  }

  async processMessage(message: string, sessionId: string, token: string, entrepriseId: number) {
    try {
      const result = await axios.post(`${this.agentUrl}/chat`, {
        session_id: sessionId,
        message,
        token,
        entreprise_id: entrepriseId,
      });
      return this.formatResponse(result.data);
    } catch (error) {
      this.logger.error(
        'Erreur agent Python:',
        error.response?.data || error.message,
      );
      return {
        status: 'final',
        response:
          "Désolé, je n'ai pas pu contacter l'assistant pour le moment. Vérifie que le service agent est démarré.",
      };
    }
  }

  async confirmAction(confirmed: boolean, sessionId: string, token: string) {
    try {
      const result = await axios.post(`${this.agentUrl}/chat/confirm`, {
        session_id: sessionId,
        confirmed,
        token,
      });
      return this.formatResponse(result.data);
    } catch (error) {
      this.logger.error(
        'Erreur confirmation agent Python:',
        error.response?.data || error.message,
      );
      return {
        status: 'final',
        response: "Erreur lors de la confirmation de l'action.",
      };
    }
  }

  async uploadCsv(contenuBase64: string, filename: string, sessionId: string, token: string) {
    try {
      const result = await axios.post(`${this.agentUrl}/chat/upload-csv`, {
        session_id: sessionId,
        contenu_base64: contenuBase64,
        filename,
        token,
      });
      return {
        status: 'final',
        response: result.data.message,
      };
    } catch (error) {
      this.logger.error(
        'Erreur upload CSV agent Python:',
        error.response?.data || error.message,
      );
      return {
        status: 'final',
        response: "Erreur lors de l'import du fichier.",
      };
    }
  }

  // Traduit la réponse de l'agent Python (api.py) vers le format attendu
  // par Chat.tsx : { status, response } ou { status: 'confirmation_required', question, details }
  //
  // L'agent Python peut renvoyer trois formes de payload :
  //   - { status: "confirmation_required", question, details }
  //   - { status: "final", reply: "..." }
  //   - { status: "error", message: "..." }  (ex. confirmation déjà en
  //     attente côté session Python — voir /chat dans api.py)
  // Le cas "error" n'était pas géré ici : data.reply valait alors
  // `undefined`, ce qui produisait { status: "final", response: undefined }
  // (donc une clé "response" absente du JSON final), et le frontend
  // affichait son message de fallback générique sans aucune indication
  // de la vraie cause.
  private formatResponse(data: any) {
    if (data.status === 'confirmation_required') {
      return {
        status: 'confirmation_required',
        question: data.question,
        details: data.details,
      };
    }

    if (data.status === 'error') {
      return {
        status: 'final',
        response: data.message,
      };
    }

    return {
      status: 'final',
      response: data.reply,
    };
  }
}