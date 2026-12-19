import { BadRequestException, Controller, Delete, Get, Param, Post, Put, UploadedFile, UseInterceptors, Body } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Auth, Roles } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { KnowledgeService } from './knowledge.service';
import { uploadedFilename } from '../../common/upload/filename';

const MAX_FILE = 15 * 1024 * 1024;

@ApiTags('knowledge')
@ApiBearerAuth()
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get()
  list(@Auth() auth: AuthContext) {
    return this.knowledge.list(auth.tenantId);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE } }))
  upload(@Auth() auth: AuthContext, @UploadedFile() file: Express.Multer.File | undefined, @Body('title') title?: string) {
    if (!file) throw new BadRequestException('Archivo requerido (campo "file")');
    return this.knowledge.ingest(auth.tenantId, auth.userId, title?.trim() || uploadedFilename(file.originalname), file.mimetype, file.buffer);
  }

  @Put(':id')
  @Roles('OWNER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE } }))
  async replace(@Auth() auth: AuthContext, @Param('id') id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Archivo requerido (campo "file")');
    await this.knowledge.replace(auth.tenantId, auth.userId, id, file.mimetype, file.buffer);
    return { ok: true };
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async remove(@Auth() auth: AuthContext, @Param('id') id: string) {
    await this.knowledge.remove(auth.tenantId, auth.userId, id);
    return { ok: true };
  }

  @Post('search')
  search(@Auth() auth: AuthContext, @Body('query') query: string) {
    if (!query || query.length < 2) throw new BadRequestException('query requerido');
    return this.knowledge.search(auth.tenantId, query, 5);
  }
}
