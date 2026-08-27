import { Controller, Post, Body, UseGuards, Req, UseInterceptors, UploadedFile } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { ChatbotService } from './chatbot.service';
import { CurrentEntreprise } from '../auth/decorators/current-entreprise.decorator';
import { EntrepriseActiveGuard } from '../auth/guards/entreprise-active.guard';

@Controller('api/chat')
@UseGuards(AuthGuard('jwt'), EntrepriseActiveGuard)
export class ChatbotController {
  constructor(private readonly chatbotService: ChatbotService) {}

  private extractToken(req: any): string {
    return req.cookies?.access_token ?? '';
  }

  @Post()
  async sendMessage(
    @Body('message') message: string,
    @CurrentEntreprise() entrepriseId: number,
    @Req() req: any,
  ) {
    const token = this.extractToken(req);
    return this.chatbotService.processMessage(message, String(entrepriseId), token, entrepriseId);
  }

  @Post('confirm')
  async confirmAction(
    @Body('confirmed') confirmed: boolean,
    @CurrentEntreprise() entrepriseId: number,
    @Req() req: any,
  ) {
    const token = this.extractToken(req);
    return this.chatbotService.confirmAction(confirmed, String(entrepriseId), token);
  }

  @Post('upload-csv')
  @UseInterceptors(FileInterceptor('file'))
  async uploadCsv(
    @UploadedFile() file: Express.Multer.File,
    @CurrentEntreprise() entrepriseId: number,
    @Req() req: any,
  ) {
    const token = this.extractToken(req);
    const contenuBase64 = file.buffer.toString('base64');
    return this.chatbotService.uploadCsv(contenuBase64, file.originalname, String(entrepriseId), token);
  }
}